// AI-generated (Claude)
import { File, Paths } from 'expo-file-system';
import { useSyncExternalStore } from 'react';

import {
  checkpoint,
  deleteHealthDive,
  healthComponents,
  healthHistory,
  listHealthDives,
  recoverHealth,
  saveHealthDive,
} from '../../../modules/dive-health/src';
import {
  dcListComputers,
  getDive,
  getProfile,
  listDiveSites,
  listDives,
  listSampleHashes,
} from '../../../modules/ssrf-core/src';
import { recordProblem } from '@/lib/diagnostics';
import {
  flush,
  logbookStamp,
  persistTarget,
  removedDives,
  sameLogbook,
  unchangedSince,
} from '@/lib/logbook-persist';
import type { LogbookStamp } from '@/models/logbook-stamp';
import type { Dive, GradientFactors } from '@/models';
import {
  diveIdentity,
  fullHash,
  healthDiveInfo,
  healthSamples,
  requiredComponents,
  seriesFingerprint,
  shouldSync,
  type HealthDive,
  type SeriesFingerprint,
  withSamples,
} from '@/models/health-sync';
import {
  planHealthSync,
  type Candidate,
  type HealthStep,
  type History,
} from '@/models/health-plan';
import { HealthOperations } from './operations';
import { knownSeries, rememberSeries } from './series-cache';

export {
  canWriteHealth,
  isHealthAvailable,
  requestHealthAuthorization,
} from '../../../modules/dive-health/src';

export type HealthSyncSummary = {
  /** Dives written: new ones and changed ones. */
  written: number;
  removed: number;
  unchanged: number;
  /** Dives another app already has in Health. */
  elsewhere: number;
  /** Dives whose workout holds another device's newer version. */
  conflicts: number;
  incomplete: number;
  /** Dives this device synced whose workout was removed on another device or in Health. */
  removedElsewhere: number;
  failed: number;
};

export type HealthSyncStatus = {
  running: boolean;
  /** Real instant of the last finished sync, ms. */
  lastSyncAt: number | null;
  last: HealthSyncSummary | null;
  /** Why the last sync stopped, if it did. */
  error: string | null;
  /** While running: dives done and to do. */
  progress: { done: number; total: number } | null;
};

let status: HealthSyncStatus = {
  running: false,
  lastSyncAt: null,
  last: null,
  error: null,
  progress: null,
};
const listeners = new Set<() => void>();

function set(patch: Partial<HealthSyncStatus>): void {
  status = { ...status, ...patch };
  for (const listener of listeners) {
    listener();
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useHealthSyncStatus(): HealthSyncStatus {
  return useSyncExternalStore(subscribe, () => status);
}

/** The longest the scan holds the JS thread before it lets the UI have it. */
const BUSY_MS = 8;

/** Lets the UI breathe between dives; a first sync of a big log takes a while. */
function yieldToUi(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function scopeName() {
  const path = persistTarget();
  if (!path) throw Error('No logbook loaded');
  // iOS may move the app container between launches.
  return path.split('/Documents/').pop()!;
}

/** The Health key each dive id was synced under, in the logbook the ids are of. */
const known = new Map<number, string>();
let knownIn: LogbookStamp | null = null;

function legacyHistory(): Record<string, string> {
  const file = new File(Paths.document, 'health-sync.json');
  if (!file.exists) return {};
  const data = JSON.parse(file.textSync());
  if (
    !data ||
    typeof data !== 'object' ||
    Array.isArray(data) ||
    Object.values(data).some((value) => typeof value !== 'string')
  )
    throw Error('Invalid legacy Health history');
  return data;
}

type Gone = () => boolean;

/**
 * The logbook as Health would have it. Reads every dive before anything is written, and
 * keeps only fingerprints: the few payloads that need writing are made again.
 */
async function collectLocal(gf: GradientFactors, gone: Gone) {
  const sites = new Map(listDiveSites().map((site) => [site.uuid, site]));
  const vendors = dcListComputers().map((entry) => entry.vendor);
  const infoOf = (dive: Dive, key: string) =>
    healthDiveInfo(dive, key, sites.get(dive.siteUuid), vendors);
  const samplesOf = (dive: Dive) =>
    healthSamples(getProfile(dive.id, 0, gf).entry, dive.durationSec);

  // Only a dive whose samples are new to the sync needs its profile computed.
  const sampleHashes = new Map(listSampleHashes().map(({ id, hash }) => [id, hash]));
  const cached = knownSeries();
  const series: Record<string, SeriesFingerprint> = {};
  const seriesOf = (dive: Dive) => {
    const hash = sampleHashes.get(dive.id);
    if (hash === undefined) return seriesFingerprint(samplesOf(dive));
    const source = `${hash}:${dive.durationSec}`;
    return (series[source] ??= cached[source] ?? seriesFingerprint(samplesOf(dive)));
  };

  const dives = new Map<string, Candidate & { id: number }>();
  const starts = new Map<string, number>();
  const ambiguous = new Set<string>();
  let resumed = Date.now();
  for (const item of listDives().filter(shouldSync)) {
    if (Date.now() - resumed > BUSY_MS) {
      await yieldToUi();
      resumed = Date.now();
    }
    if (gone()) return null;
    const dive = getDive(item.id);
    const key = diveIdentity(dive);
    const info = infoOf(dive, key);
    const fingerprint = seriesOf(dive);
    const wall = `subsurface:${item.when}`;
    starts.set(wall, (starts.get(wall) ?? 0) + 1);
    if (dives.has(key)) ambiguous.add(key);
    dives.set(key, {
      key,
      id: item.id,
      startMs: info.startMs,
      endMs: info.endMs,
      hash: fullHash(info, fingerprint),
      legacy: wall,
      components: requiredComponents(info, fingerprint),
      previousHash: key === wall ? info.hash : infoOf(dive, wall).hash,
    });
  }
  if (dives.size === 0 || gone()) return null;
  rememberSeries(series);

  /** A dive with all its samples, to be written. */
  const payload = (id: number, key: string) => {
    const dive = getDive(id);
    return withSamples(infoOf(dive, key), samplesOf(dive));
  };
  return { local: { dives, starts, ambiguous }, payload };
}

/** Carries out one step, and counts it. Throws if Health refused. */
async function takeStep(
  { key, dive, moved, duplicates, action, partial }: HealthStep,
  { scope, allowed, payload, gone, summary }: {
    scope: string;
    allowed: number;
    payload: (id: number, key: string) => HealthDive;
    gone: Gone;
    summary: HealthSyncSummary;
  },
) {
  for (const duplicate of duplicates) {
    if (gone()) return;
    await deleteHealthDive(duplicate.uuid);
  }
  if (gone()) return;
  switch (action.kind) {
    case 'write': {
      if (!dive) break;
      const full = payload(dive.id, key);
      if (full.hash !== dive.hash) {
        // Or a fingerprint is wrong: the next sync works them all out again.
        rememberSeries({});
        throw Error('Dive changed during Health sync');
      }
      const remote = await saveHealthDive(full, dive.components & allowed, action.previous);
      checkpoint(scope, key, { local: dive.hash, remote, alias: key });
      known.set(dive.id, key);
      if (moved) checkpoint(scope, moved, null);
      summary.written++;
      break;
    }
    case 'delete':
      await deleteHealthDive(action.workout.uuid);
      checkpoint(scope, key, null);
      summary.removed++;
      break;
    case 'remember':
      checkpoint(scope, key, action.checkpoint);
      summary[action.checkpoint.remote?.hash === dive?.hash ? 'unchanged' : 'conflicts']++;
      break;
    case 'conflict':
      summary.conflicts++;
      break;
    default:
      summary[action.kind]++;
  }
  if (partial) summary.incomplete++;
}

async function runOnce(gf: GradientFactors, cancelled: () => boolean) {
  const summary: HealthSyncSummary = {
    written: 0,
    removed: 0,
    unchanged: 0,
    elsewhere: 0,
    conflicts: 0,
    incomplete: 0,
    removedElsewhere: 0,
    failed: 0,
  };
  await flush();
  const scope = scopeName();
  const stamp = logbookStamp();
  const gone = () => {
    if (cancelled()) return true;
    if (!unchangedSince(stamp)) throw Error('Logbook changed during sync');
    return false;
  };
  if (!knownIn || !sameLogbook(knownIn)) {
    known.clear();
    knownIn = stamp;
  }
  if (gone()) return summary;
  const collected = await collectLocal(gf, gone);
  if (!collected) return summary;
  const { local, payload } = collected;
  const history = healthHistory(scope);
  const legacy = legacyHistory();
  const allowed = healthComponents();

  await recoverHealth();
  const { synced: workouts, foreign } = await listHealthDives();
  const deleted = new Set<string>();
  for (const id of removedDives()) {
    const key = known.get(id);
    if (key && !local.dives.has(key)) deleted.add(key);
  }
  const steps = planHealthSync({
    local,
    deleted,
    known,
    history,
    legacy,
    workouts,
    foreign,
    allowed,
  });

  for (const [index, step] of steps.entries()) {
    if (gone()) return summary;
    set({ progress: { done: index, total: steps.length } });
    if (step.dive && !step.moved) known.set(step.dive.id, step.key);
    if (step.adopted) checkpoint(scope, step.key, step.adopted);
    try {
      await takeStep(step, { scope, allowed, payload, gone, summary });
    } catch (error) {
      summary.failed++;
      recordProblem('health sync operation', error);
      // A failed native transaction must recover before the next write.
      break;
    }
  }
  return summary;
}

const operations = new HealthOperations<GradientFactors>(async (gf, cancelled) => {
  set({ running: true, error: null, progress: null });
  try {
    const last = await runOnce(gf, cancelled);
    if (cancelled()) return false;
    set({ last, lastSyncAt: Date.now() });
    return !last.failed && !last.conflicts && !last.incomplete;
  } catch (error) {
    recordProblem('health sync', error);
    set({ error: error instanceof Error ? error.message : String(error) });
    return false;
  } finally {
    set({ running: false, progress: null });
  }
});

export function enableHealth(on: boolean) {
  operations.enable(on);
}

export function syncHealth(gf: GradientFactors) {
  return operations.sync(gf);
}

export function removeAllFromHealth(disable: () => Promise<unknown>) {
  return operations.remove(async () => {
    await disable();
    const scope = scopeName();
    const history: History = healthHistory(scope);
    await recoverHealth();
    const { synced } = await listHealthDives();
    const failed = new Set<string>();
    let removed = 0;
    for (const workout of synced) {
      try {
        await deleteHealthDive(workout.uuid);
        removed++;
      } catch (error) {
        failed.add(workout.key);
        recordProblem('health remove', error);
      }
    }
    for (const [key, entry] of Object.entries(history)) {
      if (!failed.has(entry.alias)) checkpoint(scope, key, null);
    }
    if (failed.size) throw Error(`Could not remove ${failed.size} dives`);
    const file = new File(Paths.document, 'health-sync.json');
    if (file.exists) file.delete();
    set({ last: null, lastSyncAt: null, error: null });
    return removed;
  });
}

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
import { currentRevision, flush, logbookRevision, persistTarget } from '@/lib/logbook-persist';
import type { GradientFactors } from '@/models';
import {
  diveIdentity,
  fullHash,
  healthDiveInfo,
  healthSamples,
  requiredComponents,
  seriesFingerprint,
  shouldSync,
  type SeriesFingerprint,
  withSamples,
} from '@/models/health-sync';
import {
  decide,
  groupWorkouts,
  resolveAlias,
  type Candidate,
  type History,
} from '@/models/health-plan';
import { HealthOperations } from './operations';
import { knownSeries, rememberSeries } from './series-cache';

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

let session = -1;
const known = new Map<number, string>();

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
  const snapshot = logbookRevision();
  const stale = () => {
    if (cancelled()) return true;
    if (snapshot.revision !== currentRevision()) throw Error('Logbook changed during sync');
    return false;
  };
  if (session !== snapshot.session) {
    known.clear();
    session = snapshot.session;
  }
  const dives = listDives().filter(shouldSync);
  if (!dives.length || stale()) return summary;
  const history = healthHistory(scope);
  const legacy = legacyHistory();
  const sites = new Map(listDiveSites().map((site) => [site.uuid, site]));
  const vendors = dcListComputers().map((entry) => entry.vendor);
  const allowed = healthComponents();
  const local = new Map<string, Candidate & { id: number; previousHash: string }>();
  const times = new Map<string, number>();
  const ambiguous = new Set<string>();
  const infoOf = (dive: ReturnType<typeof getDive>, key: string) =>
    healthDiveInfo(dive, key, sites.get(dive.siteUuid), vendors);
  const samplesOf = (dive: ReturnType<typeof getDive>) =>
    healthSamples(getProfile(dive.id, 0, gf).entry, dive.durationSec);
  // Only a dive whose samples are new to the sync needs its profile computed.
  const sampleHashes = new Map(listSampleHashes().map(({ id, hash }) => [id, hash]));
  const cached = knownSeries();
  const series: Record<string, SeriesFingerprint> = {};
  const seriesOf = (dive: ReturnType<typeof getDive>) => {
    const hash = sampleHashes.get(dive.id);
    if (hash === undefined) return seriesFingerprint(samplesOf(dive));
    const source = `${hash}:${dive.durationSec}`;
    return (series[source] ??= cached[source] ?? seriesFingerprint(samplesOf(dive)));
  };

  // Complete every read before allowing any cleanup. Only keep fingerprints
  // in memory and reconstruct the few payloads that actually need writing.
  let resumed = Date.now();
  for (const item of dives) {
    if (Date.now() - resumed > BUSY_MS) {
      await yieldToUi();
      resumed = Date.now();
    }
    if (stale()) return summary;
    const dive = getDive(item.id);
    const key = diveIdentity(dive);
    const info = infoOf(dive, key);
    const fingerprint = seriesOf(dive);
    const wall = `subsurface:${item.when}`;
    const previousHash =
      key === wall
        ? info.hash
        : infoOf(dive, wall).hash;
    times.set(wall, (times.get(wall) ?? 0) + 1);
    if (local.has(key)) ambiguous.add(key);
    local.set(key, {
      key,
      id: item.id,
      startMs: info.startMs,
      endMs: info.endMs,
      hash: fullHash(info, fingerprint),
      legacy: wall,
      components: requiredComponents(info, fingerprint),
      previousHash,
    });
  }

  if (stale()) return summary;
  rememberSeries(series);
  await recoverHealth();
  const { synced, foreign } = await listHealthDives();
  const groups = groupWorkouts(synced);
  const keys = new Set(groups.keys());
  const collisions = new Set(
    [...keys]
      .filter((k) => /^subsurface:\d+:\d+$/.test(k))
      .map((k) => k.slice(0, k.lastIndexOf(':'))),
  );
  const deleted = new Set<string>();
  for (const id of snapshot.removedIds) {
    const key = known.get(id);
    if (key && !local.has(key)) deleted.add(key);
  }
  const work = [...local.keys(), ...deleted];
  for (const [index, key] of work.entries()) {
    if (stale()) return summary;
    set({ progress: { done: index, total: work.length } });
    const dive = local.get(key);
    // A time correction on a manual dive can still be traced within a load.
    // Never use a process id as evidence once a logbook has been reloaded.
    const prior = dive && known.get(dive.id);
    const moved = prior && prior !== key && !local.has(prior) && !history[key] ? prior : null;
    let last = history[moved ?? key];
    const alias = dive ? resolveAlias(dive, last, keys) : (last?.alias ?? key);
    if (
      ambiguous.has(key) ||
      (dive &&
        (collisions.has(dive.legacy) || (times.get(dive.legacy)! > 1 && keys.has(dive.legacy)))) ||
      (alias !== key && keys.has(key))
    ) {
      summary.conflicts++;
      continue;
    }
    const group = groups.get(alias) ?? [];
    const current = group[0] ?? null;
    if (group.some((w) => w.hash !== current.hash || w.components !== current.components)) {
      summary.conflicts++;
      continue;
    }
    if (dive) {
      if (!moved) known.set(dive.id, key);
      if (!last && legacy[dive.legacy] && !current) {
        // Preserve a pre-upgrade removal. Only a subsequent local edit may restore it.
        last = { local: dive.hash, remote: null, alias };
        checkpoint(scope, key, last);
      }
    }
    const action = decide(
      dive && { ...dive, components: dive.components & allowed },
      current,
      last,
      foreign,
      deleted.has(key),
    );
    if (action.kind === 'conflict') {
      summary.conflicts++;
      continue;
    }
    try {
      for (const duplicate of group.slice(1)) {
        if (stale()) return summary;
        await deleteHealthDive(duplicate.uuid);
      }
      if (stale()) return summary;
      if (action.kind === 'write' && dive) {
        if (current && current.components & ~allowed) {
          summary.incomplete++;
          continue;
        }
        const source = getDive(dive.id);
        const full = withSamples(infoOf(source, key), samplesOf(source));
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
      } else if (action.kind === 'delete') {
        await deleteHealthDive(action.workout.uuid);
        checkpoint(scope, key, null);
        summary.removed++;
      } else if (action.kind === 'remember') {
        checkpoint(scope, key, action.checkpoint);
        if (current?.hash !== dive?.hash) summary.conflicts++;
        else summary.unchanged++;
      } else if (action.kind !== 'write') {
        summary[action.kind]++;
      }
      if (dive && dive.components & ~allowed && action.kind !== 'elsewhere') summary.incomplete++;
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

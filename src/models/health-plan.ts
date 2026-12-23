// AI-generated (Claude)
import type { HealthDive } from './health-sync';

export type SyncedWorkout = {
  uuid: string;
  key: string;
  hash: string;
  version: number;
  components: number;
};
type Span = Pick<HealthDive, 'startMs' | 'endMs'>;
export type ForeignWorkout = Span & { source: string };
export type Checkpoint = { local: string; remote: SyncedWorkout | null; alias: string };
export type History = Record<string, Checkpoint>;
export type Candidate = Span & {
  key: string;
  hash: string;
  components: number;
  legacy: string;
  previousHash?: string;
};
type Action =
  | { kind: 'write'; previous: SyncedWorkout | null }
  | { kind: 'delete'; workout: SyncedWorkout }
  | { kind: 'remember'; checkpoint: Checkpoint }
  | { kind: 'conflict' | 'elsewhere' | 'removedElsewhere' | 'unchanged' };

export function parseHistory(json: string): History {
  const history = JSON.parse(json);
  if (!history || typeof history !== 'object' || Array.isArray(history))
    throw Error('Invalid Health history');
  for (const [key, entry] of Object.entries(history as History)) {
    const remote = entry?.remote;
    if (
      !key.startsWith('subsurface:') ||
      typeof entry?.local !== 'string' ||
      typeof entry.alias !== 'string' ||
      (remote !== null &&
        (!remote ||
          remote.key !== entry.alias ||
          typeof remote.hash !== 'string' ||
          typeof remote.uuid !== 'string' ||
          !Number.isSafeInteger(remote.version) ||
          !Number.isInteger(remote.components)))
    ) {
      throw Error('Invalid Health checkpoint');
    }
  }
  return history;
}

function match(a: Span, b: Span) {
  const overlap = Math.min(a.endMs, b.endMs) - Math.max(a.startMs, b.startMs);
  if (overlap <= 0) return 'none';
  const longer = Math.max(a.endMs - a.startMs, b.endMs - b.startMs);
  return Math.abs(a.startMs - b.startMs) <= 120000 && overlap >= longer * 0.8
    ? 'likely'
    : 'possible';
}

function same(a: SyncedWorkout | null, b: SyncedWorkout | null) {
  return a?.uuid === b?.uuid && a?.version === b?.version && a?.hash === b?.hash;
}

/** One three-way decision per identity. Absence alone never authorizes deletion. */
export function decide(
  dive: Candidate | undefined,
  current: SyncedWorkout | null,
  last: Checkpoint | undefined,
  foreign: readonly ForeignWorkout[],
  confirmedDelete: boolean,
): Action {
  if (!dive) {
    if (!confirmedDelete || !current || !last) return { kind: 'unchanged' };
    return same(current, last.remote) && last.local === current.hash
      ? { kind: 'delete', workout: current }
      : { kind: 'conflict' };
  }
  const matches = foreign.map((other) => match(dive, other));
  if (matches.includes('likely')) return { kind: current ? 'conflict' : 'elsewhere' };
  if (matches.includes('possible')) return { kind: 'conflict' };

  if (current && current.key === dive.legacy && current.hash === dive.previousHash) {
    return { kind: 'write', previous: current };
  }
  const checkpoint = {
    local: dive.hash,
    remote: current,
    alias: current?.key ?? last?.alias ?? dive.key,
  };
  if (current?.hash === dive.hash) {
    if (dive.components & ~current.components) return { kind: 'write', previous: current };
    return last?.local === dive.hash && same(current, last.remote)
      ? { kind: 'unchanged' }
      : { kind: 'remember', checkpoint };
  }
  if (!last) return current ? { kind: 'remember', checkpoint } : { kind: 'write', previous: null };
  if (last.local === dive.hash) {
    if (!current) return { kind: 'removedElsewhere' };
    return { kind: 'conflict' };
  }
  if (!same(current, last.remote) || (current && last.local !== current.hash))
    return { kind: 'conflict' };
  return { kind: 'write', previous: current };
}

/** Resolve pre-upgrade wall-clock identifiers once. Never guess between collisions. */
export function resolveAlias(dive: Candidate, last: Checkpoint | undefined, keys: Set<string>) {
  if (last) return last.alias;
  if (keys.has(dive.key)) return dive.key;
  if (keys.has(dive.legacy)) return dive.legacy;
  return dive.key;
}

export function groupWorkouts(workouts: SyncedWorkout[]) {
  const groups = new Map<string, SyncedWorkout[]>();
  for (const workout of workouts) {
    const group = groups.get(workout.key) ?? [];
    group.push(workout);
    groups.set(workout.key, group);
  }
  for (const group of groups.values()) {
    group.sort((a, b) => b.version - a.version || (a.uuid < b.uuid ? -1 : 1));
  }
  return groups;
}

/** The dives of the logbook, as a sync compares them. */
export type LocalDives = {
  /** By identity. */
  dives: ReadonlyMap<string, Candidate & { id: number }>;
  /** Identities two dives share, so that neither can be told from the other. */
  ambiguous: ReadonlySet<string>;
  /** How many dives start at each wall clock time, by the identifier made of it alone. */
  starts: ReadonlyMap<string, number>;
};

/** What to do about one identity. */
export type HealthStep = {
  key: string;
  dive?: Candidate & { id: number };
  /** The identity its workout is under, if correcting the dive's time gave it another. */
  moved: string | null;
  /** Written before anything else: a removal from before there were checkpoints. */
  adopted: Checkpoint | null;
  /** Older copies of the same workout, which go whatever else happens. */
  duplicates: readonly SyncedWorkout[];
  action: Action | { kind: 'incomplete' };
  /** Something of the dive cannot be written with the access there is. */
  partial: boolean;
};

/**
 * One step per identity, in the order of the logbook and then what was deleted from it.
 * Decides everything, and does nothing: whoever carries the steps out has no rule to add,
 * and only has to stop when the logbook changes.
 */
export function planHealthSync({
  local,
  deleted,
  known,
  history,
  legacy,
  workouts,
  foreign,
  allowed,
}: {
  local: LocalDives;
  /** Identities of dives the diver deleted while this logbook was open. */
  deleted: ReadonlySet<string>;
  /** The identity each dive id was last synced under, in this logbook. */
  known: ReadonlyMap<number, string>;
  history: History;
  /** What a build before checkpoints had synced, by wall clock identifier. */
  legacy: Readonly<Record<string, string>>;
  workouts: SyncedWorkout[];
  foreign: readonly ForeignWorkout[];
  /** The components of a workout there is access to write. */
  allowed: number;
}): HealthStep[] {
  const groups = groupWorkouts(workouts);
  const keys = new Set(groups.keys());
  // Wall clock identifiers that newer ones, which tell two dives of one minute apart, are of.
  const collisions = new Set(
    [...keys]
      .filter((key) => /^subsurface:\d+:\d+$/.test(key))
      .map((key) => key.slice(0, key.lastIndexOf(':'))),
  );

  return [...local.dives.keys(), ...deleted].map((key): HealthStep => {
    const unclear: HealthStep = {
      key,
      moved: null,
      adopted: null,
      duplicates: [],
      action: { kind: 'conflict' },
      partial: false,
    };
    const dive = local.dives.get(key);
    // A time correction on a manual dive can still be traced within a load.
    // Never use a process id as evidence once a logbook has been reloaded.
    const prior = dive && known.get(dive.id);
    const moved =
      prior && prior !== key && !local.dives.has(prior) && !history[key] ? prior : null;
    let last: Checkpoint | undefined = history[moved ?? key];
    const alias = dive ? resolveAlias(dive, last, keys) : (last?.alias ?? key);
    if (
      local.ambiguous.has(key) ||
      (dive &&
        (collisions.has(dive.legacy) ||
          (local.starts.get(dive.legacy)! > 1 && keys.has(dive.legacy)))) ||
      (alias !== key && keys.has(key))
    ) {
      return unclear;
    }
    const group = groups.get(alias) ?? [];
    const current = group[0] ?? null;
    if (group.some((w) => w.hash !== current.hash || w.components !== current.components)) {
      return unclear;
    }

    let adopted: Checkpoint | null = null;
    if (dive && !last && legacy[dive.legacy] && !current) {
      // Preserve a pre-upgrade removal. Only a subsequent local edit may restore it.
      last = adopted = { local: dive.hash, remote: null, alias };
    }
    const action = decide(
      dive && { ...dive, components: dive.components & allowed },
      current,
      last,
      foreign,
      deleted.has(key),
    );
    if (action.kind === 'conflict') {
      return { ...unclear, dive, moved, adopted };
    }
    // Replacing it would drop what this device may not write back.
    const blocked = action.kind === 'write' && current && current.components & ~allowed;
    return {
      key,
      dive,
      moved,
      adopted,
      duplicates: group.slice(1),
      action: blocked ? { kind: 'incomplete' } : action,
      partial:
        !blocked && !!dive && !!(dive.components & ~allowed) && action.kind !== 'elsewhere',
    };
  });
}

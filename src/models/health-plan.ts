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

export function requiredComponents(dive: HealthDive): number {
  return (
    (dive.depth.length ? 1 : 0) |
    (dive.waterTemperature.length ? 2 : 0) |
    (dive.heartRate.length ? 4 : 0) |
    (dive.location ? 8 : 0)
  );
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

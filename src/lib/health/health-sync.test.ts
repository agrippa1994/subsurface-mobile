// AI-generated (Claude)
import { beforeEach, expect, it, vi } from 'vitest';
import type { History, SyncedWorkout } from '@/models/health-plan';
import type { HealthDive } from '@/models/health-sync';
import { enableHealth, removeAllFromHealth, syncHealth } from './health-sync';

const state = vi.hoisted(() => ({
  ids: [1, 2],
  session: 0,
  revision: 0,
  removed: new Set<number>(),
  history: {} as History,
  workouts: [] as SyncedWorkout[],
  shift: 0,
  readFailure: 0,
  profileFailure: 0,
  reload: false,
  note: '',
  samples: {} as Record<number, string>,
  profiles: [] as number[],
  failedDelete: '',
  remove: vi.fn(),
  save: vi.fn(),
  recover: vi.fn(),
}));

vi.mock('expo-file-system', () => ({
  Paths: {},
  File: class {
    exists = false;
  },
}));
vi.mock('expo-constants', () => ({ default: { expoConfig: { version: '1' } } }));
vi.mock('@/lib/diagnostics', () => ({ recordProblem: vi.fn() }));
vi.mock('@/lib/logbook-persist', () => ({
  flush: async () => {},
  persistTarget: () => '/Documents/logbook.ssrf',
  logbookStamp: () => ({ session: state.session, revision: state.revision }),
  sameLogbook: (stamp: { session: number }) => stamp.session === state.session,
  unchangedSince: (stamp: { session: number; revision: number }) =>
    stamp.session === state.session && stamp.revision === state.revision,
  removedDives: () => state.removed,
}));
vi.mock('../../../modules/ssrf-core/src', () => ({
  listDives: () => state.ids.map((id) => ({ id, when: id + state.shift, durationSec: 30 })),
  listDiveSites: () => [],
  dcListComputers: () => [],
  listSampleHashes: () =>
    state.ids.map((id) => ({ id, hash: `${id}-${state.samples[id] ?? 'recorded'}` })),
  getProfile: (id: number) => {
    state.profiles.push(id);
    if (state.profileFailure === id) throw Error('profile');
    return { entry: [] };
  },
  getDive: (id: number) => {
    if (state.readFailure === id) throw Error('read');
    return {
      id,
      when: id + state.shift,
      durationSec: 30,
      dcs: [],
      siteName: '',
      tripLocation: '',
      buddy: '',
      diveguide: '',
      tags: [],
      suit: '',
      notes: state.note,
      cylinders: [],
    };
  },
}));
vi.mock('../../../modules/dive-health/src', () => ({
  healthHistory: () => ({ ...state.history }),
  healthComponents: () => 15,
  recoverHealth: state.recover,
  checkpoint: (_scope: string, key: string, value: History[string] | null) => {
    if (value) state.history[key] = value;
    else delete state.history[key];
  },
  listHealthDives: async () => {
    if (state.reload) state.revision++;
    return { synced: state.workouts, foreign: [] };
  },
  saveHealthDive: async (dive: HealthDive, components: number, previous: SyncedWorkout | null) => {
    state.save(previous);
    const workout = { key: dive.key, uuid: dive.key, version: 1, hash: dive.hash, components };
    state.workouts = [...state.workouts.filter((w) => w.uuid !== previous?.uuid), workout];
    return workout;
  },
  deleteHealthDive: async (uuid: string) => {
    state.remove(uuid);
    if (uuid === state.failedDelete) throw Error('denied');
    state.workouts = state.workouts.filter((w) => w.uuid !== uuid);
  },
}));

const sync = () => syncHealth({ gfLow: 30, gfHigh: 85 });
beforeEach(async () => {
  Object.assign(state, {
    ids: [1, 2],
    session: state.session + 1,
    history: {},
    workouts: [],
    removed: new Set(),
    shift: 0,
    readFailure: 0,
    profileFailure: 0,
    reload: false,
    note: '',
    samples: {},
    failedDelete: '',
  });
  enableHealth(true);
  expect(await sync()).toBe(true);
  expect(state.workouts).toHaveLength(2);
  vi.clearAllMocks();
  state.profiles = [];
});

it('blocks all operations on a partial read or profile failure', async () => {
  state.readFailure = 2;
  expect(await sync()).toBe(false);
  state.readFailure = 0;
  state.note = 'edited';
  state.samples = { 2: 'corrected' };
  state.profileFailure = 2;
  expect(await sync()).toBe(false);
  expect(state.recover).not.toHaveBeenCalled();
  expect(state.remove).not.toHaveBeenCalled();
  expect(state.save).not.toHaveBeenCalled();
});
it('does no duplicate cleanup on empty or changing snapshots', async () => {
  state.workouts.push({ ...state.workouts[0], uuid: 'duplicate' });
  state.ids = [];
  await sync();
  state.ids = [1];
  state.reload = true;
  expect(await sync()).toBe(false);
  expect(state.remove).not.toHaveBeenCalled();
});
it('requires a deletion in the same loaded session', async () => {
  state.ids = [2];
  await sync();
  expect(state.remove).not.toHaveBeenCalled();
  state.removed.add(1);
  await sync();
  expect(state.remove).toHaveBeenCalledWith('subsurface:1');
});
it('never carries old process ids across reloads', async () => {
  state.ids = [2];
  state.session++;
  state.removed.add(1);
  await sync();
  expect(state.remove).not.toHaveBeenCalled();
});
it('passes the previous workout to native replacement without deleting it first', async () => {
  const previous = state.workouts[0];
  state.note = 'edited';
  expect(await sync()).toBe(true);
  expect(state.save).toHaveBeenCalledWith(previous);
  expect(state.remove).not.toHaveBeenCalled();
});
it('retains failed removal checkpoints and retries only outstanding work', async () => {
  state.failedDelete = 'subsurface:2';
  await expect(removeAllFromHealth(async () => {})).rejects.toThrow();
  expect(Object.keys(state.history)).toEqual(['subsurface:2']);
  state.failedDelete = '';
  expect(await removeAllFromHealth(async () => {})).toBe(1);
  expect(state.history).toEqual({});
});

it('replaces a manual dive corrected in the same loaded session', async () => {
  state.shift = 100;
  expect(await sync()).toBe(true);
  expect(state.workouts.map((w) => w.key)).toEqual(['subsurface:101', 'subsurface:102']);
  expect(Object.keys(state.history)).toEqual(['subsurface:101', 'subsurface:102']);
});

it('computes a profile only for a dive whose samples are new', async () => {
  await sync();
  expect(state.profiles).toEqual([]);

  // A new dive.
  state.ids = [1, 2, 3];
  await sync();
  // Once to compare, once for the samples that go to Health.
  expect(state.profiles).toEqual([3, 3]);

  state.profiles = [];
  state.samples = { 1: 'corrected' };
  await sync();
  expect(state.profiles).toEqual([1]);
});
it('needs no profile again after the logbook was reloaded', async () => {
  state.session++;
  state.ids = [2, 1];
  await sync();
  expect(state.profiles).toEqual([]);
});

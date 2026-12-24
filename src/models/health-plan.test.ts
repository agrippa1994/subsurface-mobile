// AI-generated (Claude)
import { describe, expect, it } from 'vitest';
import { decide, groupWorkouts, planHealthSync, resolveAlias } from './health-plan';
import { parseHistory } from '../../modules/dive-health/src/history';
import type { SyncedWorkout } from '../../modules/dive-health/src/types';

const key = 'subsurface:dc:1:2';
const a = { key, hash: 'a', startMs: 0, endMs: 1800000, components: 3, legacy: 'subsurface:1' };
const remote = { key, hash: 'a', uuid: 'first', version: 101, components: 3 };
const last = { local: 'a', remote, alias: key };
const newer = { ...remote, uuid: 'second', hash: 'b', version: 102 };
const edited = { ...a, hash: 'c' };

describe('Health reconciliation', () => {
  it('writes new, remembers matching and skips unchanged dives', () => {
    expect(decide(a, null, undefined, [], false).kind).toBe('write');
    expect(decide(a, remote, undefined, [], false)).toEqual({ kind: 'remember', checkpoint: last });
    expect(decide(a, remote, last, [], false).kind).toBe('unchanged');
  });
  it('leaves absent dives intact without positive deletion evidence', () => {
    expect(decide(undefined, remote, last, [], false).kind).toBe('unchanged');
    expect(decide(undefined, remote, undefined, [], true).kind).toBe('unchanged');
    expect(decide(undefined, remote, last, [], true).kind).toBe('delete');
  });
  it('preserves simultaneous edits and refuses stale deletes', () => {
    expect(decide(edited, newer, last, [], false).kind).toBe('conflict');
    expect(decide(undefined, newer, last, [], true).kind).toBe('conflict');
    expect(decide(edited, { ...remote, version: 102 }, last, [], false).kind).toBe('conflict');
    expect(decide(edited, remote, last, [], false)).toEqual({ kind: 'write', previous: remote });
  });
  it('keeps remote edits and removals, including on first adoption', () => {
    expect(decide(a, newer, last, [], false).kind).toBe('conflict');
    expect(decide(a, null, last, [], false).kind).toBe('removedElsewhere');
    expect(decide(edited, null, last, [], false).kind).toBe('conflict');
    expect(decide(a, newer, undefined, [], false)).toMatchObject({
      kind: 'remember',
      checkpoint: { remote: newer },
    });
  });
  it('backfills newly permitted components without downgrading an existing export', () => {
    expect(decide({ ...a, components: 7 }, remote, last, [], false).kind).toBe('write');
    expect(decide({ ...a, components: 1 }, remote, last, [], false).kind).toBe('unchanged');
  });
  it('distinguishes adjacent, uncertain and likely matches and preserves existing samples', () => {
    const other = (startMs: number) => [{ source: 'Suunto', startMs, endMs: startMs + a.endMs }];
    expect(decide(a, null, undefined, other(a.endMs), false).kind).toBe('write');
    expect(decide(a, remote, last, other(a.endMs - 1000), false).kind).toBe('conflict');
    expect(decide(a, null, undefined, other(30000), false).kind).toBe('elsewhere');
    expect(decide(a, remote, last, other(30000), false).kind).toBe('conflict');
  });
  it('resolves a legacy mapping after the date changes', () => {
    expect(resolveAlias(a, undefined, new Set([a.legacy]))).toBe(a.legacy);
    expect(resolveAlias({ ...a, legacy: 'new' }, { ...last, alias: a.legacy }, new Set())).toBe(
      a.legacy,
    );
  });
  it('picks the same winner for identical versions in either order', () => {
    const other = { ...remote, uuid: 'zzz' };
    for (const pair of [
      [remote, other],
      [other, remote],
    ])
      expect(groupWorkouts(pair).get(key)?.[0]).toBe(remote);
  });
  it('rejects broken history instead of treating it as a new installation', () => {
    expect(parseHistory(JSON.stringify({ [key]: last }))).toEqual({ [key]: last });
    for (const bad of [
      '{',
      '[]',
      'null',
      '{"subsurface:123":"old"}',
      JSON.stringify({ [key]: { ...last, remote: {} } }),
    ])
      expect(() => parseHistory(bad)).toThrow();
  });
});

describe('the plan of a sync', () => {
  const dive = { ...a, id: 1 };
  const base = {
    local: {
      dives: new Map([[key, dive]]),
      ambiguous: new Set<string>(),
      starts: new Map([[a.legacy, 1]]),
    },
    deleted: new Set<string>(),
    known: new Map<number, string>(),
    history: {},
    legacy: {},
    workouts: [] as SyncedWorkout[],
    foreign: [],
    allowed: 3,
  };
  const only = (change: Partial<Parameters<typeof planHealthSync>[0]>) => {
    const steps = planHealthSync({ ...base, ...change });
    expect(steps).toHaveLength(1);
    return steps[0];
  };

  it('writes a new dive, and says what access is missing for', () => {
    expect(only({})).toMatchObject({ dive, action: { kind: 'write' }, partial: false });
    expect(only({ allowed: 1 })).toMatchObject({ action: { kind: 'write' }, partial: true });
  });

  it('touches nothing of dives it cannot tell apart', () => {
    const copy = { ...remote, uuid: 'copy' };
    const ambiguous = { ...base.local, ambiguous: new Set([key]) };
    const step = only({ local: ambiguous, workouts: [remote, copy] });
    expect(step).toMatchObject({ action: { kind: 'conflict' }, duplicates: [] });
    // Not taken for the one or the other either.
    expect(step.dive).toBeUndefined();
    expect(only({ workouts: [remote, { ...copy, hash: 'b' }] }).action.kind).toBe('conflict');
  });

  it('removes equal copies of a workout whatever else it does', () => {
    const copy = { ...remote, uuid: 'copy', version: 100 };
    expect(only({ workouts: [copy, remote], history: { [key]: last } })).toMatchObject({
      duplicates: [copy],
      action: { kind: 'unchanged' },
    });
  });

  it('does not replace a workout that holds more than it may write', () => {
    const local = { ...base.local, dives: new Map([[key, { ...edited, id: 1 }]]) };
    const step = only({ local, workouts: [remote], history: { [key]: last }, allowed: 1 });
    expect(step).toMatchObject({ action: { kind: 'incomplete' }, partial: false });
  });

  it('keeps a removal from before there were checkpoints', () => {
    expect(only({ legacy: { [a.legacy]: 'x' } })).toMatchObject({
      adopted: { local: 'a', remote: null, alias: key },
      action: { kind: 'removedElsewhere' },
    });
  });

  it('follows a dive whose time was corrected, and one that was deleted', () => {
    const old = 'subsurface:dc:1:1';
    const under = { ...remote, key: old };
    const history = { [old]: { local: 'a', remote: under, alias: old } };
    const known = new Map([[1, old]]);
    expect(only({ known, history, workouts: [under] })).toMatchObject({ moved: old });
    const gone = { ...base.local, dives: new Map() };
    expect(
      only({ local: gone, deleted: new Set([old]), history, workouts: [under] }).action,
    ).toEqual({ kind: 'delete', workout: under });
  });
});

import { describe, expect, it } from 'vitest';
import { decide, groupWorkouts, parseHistory, resolveAlias } from './health-plan';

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

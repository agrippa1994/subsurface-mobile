// AI-generated (Claude)
import { expect, test } from 'vitest';

import { planSync, shortId } from './sync-plan';

const both = { local: 'a', server: 'b', relation: null, empty: false, legacy: false };

test('planSync covers every way the branches can stand', () => {
  expect(planSync({ ...both, server: null })).toEqual({ kind: 'push', head: 'a' });
  expect(planSync({ ...both, server: 'a' })).toEqual({ kind: 'up-to-date', head: 'a' });
  expect(planSync({ ...both, relation: { ahead: 2, behind: 0 } })).toEqual({
    kind: 'push',
    head: 'a',
  });
  expect(planSync({ ...both, relation: { ahead: 0, behind: 3 } })).toEqual({
    kind: 'take',
    server: 'b',
    adopt: false,
  });
  expect(planSync({ ...both, relation: { ahead: 1, behind: 1 } })).toEqual({
    kind: 'merge',
    local: 'a',
    server: 'b',
  });
  expect(() => planSync(both)).toThrow();
});

test('planSync on a first sync', () => {
  const first = { ...both, local: null };
  expect(planSync({ ...first, server: null })).toEqual({ kind: 'start' });
  expect(planSync({ ...first, empty: true })).toEqual({ kind: 'take', server: 'b', adopt: false });
  expect(planSync(first)).toEqual({ kind: 'merge', local: null, server: 'b' });
});

test('planSync adopts the whole book of a server on a legacy checkout', () => {
  expect(planSync({ ...both, relation: { ahead: 0, behind: 1 }, legacy: true })).toEqual({
    kind: 'take',
    server: 'b',
    adopt: true,
  });
});

test('shortId', () => {
  expect(shortId('0123456789abcdef')).toBe('0123456');
});

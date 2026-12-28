// AI-generated (Claude)
import { beforeEach, expect, it, vi } from 'vitest';

import { allowTurning, holdUpright } from './orientation-lock';

const { calls } = vi.hoisted(() => ({ calls: [] as string[] }));
vi.mock('expo-screen-orientation', () => ({
  OrientationLock: { PORTRAIT_UP: 'upright' },
  lockAsync: async (lock: string) => void calls.push(lock),
  unlockAsync: async () => void calls.push('free'),
}));

beforeEach(() => {
  calls.length = 0;
});

it('is free as long as a screen in front wants to turn', () => {
  holdUpright();
  const stop = allowTurning();
  stop();
  expect(calls).toEqual(['upright', 'free', 'upright']);
});

it('stays free when a dive opens over another before that one has stopped', () => {
  const below = allowTurning();
  const above = allowTurning();
  below();
  holdUpright();
  expect(calls).toEqual(['free']);
  above();
  expect(calls).toEqual(['free', 'upright']);
});

it('is free again for the dive below, whichever of the two hears of it first', () => {
  const above = allowTurning();
  above();
  const below = allowTurning();
  expect(calls.at(-1)).toBe('free');
  below();
  expect(calls.at(-1)).toBe('upright');
});

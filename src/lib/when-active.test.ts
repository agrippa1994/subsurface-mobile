// AI-generated (Claude)
import { beforeEach, expect, it, vi } from 'vitest';

import { whenActive } from './when-active';

const native = vi.hoisted(() => ({
  Platform: { OS: 'android' },
  AppState: { currentState: 'background', addEventListener: vi.fn() },
  remove: vi.fn(),
}));
vi.mock('react-native', () => native);

let change: (state: string) => void;
beforeEach(() => {
  native.Platform.OS = 'android';
  native.AppState.currentState = 'background';
  native.remove.mockReset();
  native.AppState.addEventListener.mockReset().mockImplementation((_event, handler) => {
    change = handler;
    return { remove: native.remove };
  });
});

it('waits for a paused Android app to come back', async () => {
  const done = vi.fn();
  const waiting = whenActive().then(done);
  await Promise.resolve();
  change('background');
  await Promise.resolve();
  expect(done).not.toHaveBeenCalled();
  change('active');
  await waiting;
  expect(done).toHaveBeenCalledOnce();
  expect(native.remove).toHaveBeenCalledOnce();
});

it('does not wait in front, before the state is known, or on iOS', async () => {
  native.AppState.currentState = 'active';
  await whenActive();
  native.AppState.currentState = 'unknown';
  await whenActive();
  native.Platform.OS = 'ios';
  native.AppState.currentState = 'background';
  await whenActive();
  expect(native.AppState.addEventListener).not.toHaveBeenCalled();
});

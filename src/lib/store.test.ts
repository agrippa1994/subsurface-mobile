// AI-generated (Claude)
import { expect, it, vi } from 'vitest';

import { createSignal, createStore } from './store';

it('tells whoever listens, until they stop', () => {
  const signal = createSignal<string>();
  const heard = vi.fn();
  const stop = signal.subscribe(heard);
  signal.emit('a');
  stop();
  signal.emit('b');
  expect(heard.mock.calls).toEqual([['a']]);
});

it('has the next value in place by the time it tells of it', () => {
  const store = createStore({ count: 1 });
  const seen: number[] = [];
  store.subscribe((value) => seen.push(value.count, store.get().count));
  store.set({ count: 2 });
  expect(seen).toEqual([2, 2]);
});

// AI-generated (Claude)
// State outside React: what has to outlive a screen, or is set by none.

import { useSyncExternalStore } from 'react';

/** Something that happens now and then, and whom to tell. */
export function createSignal<T = void>() {
  const listeners = new Set<(value: T) => void>();
  return {
    emit(value: T): void {
      for (const listener of listeners) {
        listener(value);
      }
    },
    /** Returns what ends it. */
    subscribe(listener: (value: T) => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export type Signal<T = void> = ReturnType<typeof createSignal<T>>;

/** A value, and whom to tell when another takes its place. */
export function createStore<T>(initial: T) {
  const changed = createSignal<T>();
  let value = initial;
  return {
    get: (): T => value,
    set(next: T): void {
      value = next;
      changed.emit(next);
    },
    subscribe: changed.subscribe,
  };
}

export type Store<T> = ReturnType<typeof createStore<T>>;

/** The value, for a component to render: it renders again with the next one. */
export function useStore<T>(store: Store<T>): T {
  return useSyncExternalStore(store.subscribe, store.get);
}

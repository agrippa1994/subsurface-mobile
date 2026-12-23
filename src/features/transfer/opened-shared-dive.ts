// AI-generated (Claude)
// The shared dive in the editor, between the import that opened it and the screen that
// shows it. The import waits until the screen is done, as the file it was given may be
// deleted afterwards, and the form reads it until then.

import type { Dive } from '@/models';
import type { Delivery } from './incoming-files';

export type OpenedSharedDive = { readonly path: string; readonly dive: Dive };

let current: (OpenedSharedDive & { finish: (delivery: Delivery) => void }) | null = null;

/** Settles once the dive was added or the editor left. */
export function openSharedDive(path: string, dive: Dive): Promise<Delivery> {
  if (current) closeSharedDive(current, 'cancelled');
  return new Promise((finish) => {
    current = { path, dive, finish };
  });
}

export function openedSharedDive(): OpenedSharedDive | null {
  return current;
}

/** Does nothing for a dive that is no longer the one open. */
export function closeSharedDive(opened: OpenedSharedDive, delivery: Delivery): void {
  if (current !== opened) return;
  const { finish } = current;
  current = null;
  finish(delivery);
}

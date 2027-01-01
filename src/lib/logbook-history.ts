// AI-generated (Claude)
// The undo history, between the module and the screens.
//
// The history itself is the native module's (modules/ssrf-core/src/core/api/history.ts). This keeps
// the last state it reported for the screens to render, and does what an undo or redo
// needs around the module's call: an undo is a mutation like any other, so the cache
// re-reads and the file is written. Free of React Native, so the Node tests reach it.

import type { QueryClient } from '@tanstack/react-query';

import {
  background,
  listDives,
  subscribeHistory,
  type HistoryEntry,
  type HistoryState,
} from '../../modules/ssrf-core/src';
import { commitLogbook } from '@/lib/logbook-write';
import { reconcileMerges } from '@/lib/merged-dives';
import { queryKeys } from '@/lib/query-keys';
import { createStore } from '@/lib/store';
import type { HistoryDirection } from '@/models/logbook-history';
import { t } from '@/i18n';

export const logbookHistory = createStore<HistoryState>({
  canUndo: false,
  canRedo: false,
  undo: null,
  redo: null,
  undoDepth: 0,
  redoDepth: 0,
  bytes: 0,
  revision: 0,
  lastAction: 'none',
});
/** The revision of the last undo or redo: what lets a screen tell why its dive went. */
let lastRestore = 0;

subscribeHistory((next) => {
  if (next.lastAction === 'undo' || next.lastAction === 'redo') {
    lastRestore = next.revision;
  }
  logbookHistory.set(next);
});

export function lastRestoreRevision(): number {
  return lastRestore;
}

// Screens a change closed, to open again if it is undone. Keyed by entry, since the
// undo may come later and from anywhere.
const screenOfChange = new Map<number, string>();

/** Says where the newest change was made from, for its undo to go back there. */
export function rememberScreenOfLastChange(href: string): void {
  const newest = logbookHistory.get().undo;
  if (newest) {
    screenOfChange.set(newest.serial, href);
  }
}

/** Where to go now that `entry` has been undone, if anywhere. */
export function screenToReopen(entry: HistoryEntry): string | undefined {
  return screenOfChange.get(entry.serial);
}

let holds = 0;
/** The undo or redo under way, if any: it runs in the background. */
let stepping: Promise<unknown> = Promise.resolve();

/**
 * Keeps undo and redo away while `work` runs. A git sync writes the server's logbook
 * straight over the file and then reloads it: an undo landing in between would save
 * over what just arrived, and the reload would then read that back as the server's.
 */
export async function holdingHistory<T>(work: () => Promise<T>): Promise<T> {
  holds += 1;
  try {
    await stepping;
    return await work();
  } finally {
    holds -= 1;
  }
}

/**
 * Undoes or redoes the newest step, and writes the logbook: a sync, or a force-quit
 * right after, must find the undone state on disk. Dive ids survive it, so what is on
 * screen only has to re-read; a dive that went is the screen's to leave.
 */
export async function stepHistory(
  client: QueryClient,
  direction: HistoryDirection,
): Promise<HistoryEntry> {
  if (holds > 0) {
    throw new Error(t('errors.syncRunning'));
  }
  const step = takeStep(client, direction);
  stepping = step.catch(() => undefined);
  return step;
}

async function takeStep(client: QueryClient, direction: HistoryDirection): Promise<HistoryEntry> {
  const { entry } = await commitLogbook(client, () => background[direction](), {
    refresh: ({ idsKept }) => (idsKept ? 'reread' : 'reset'),
    applied: () => {
      reconcileMerges(new Set(listDives().map((dive) => dive.id)));
      // Dropped, not left stale: a stale query is on screen for a frame before it is
      // read again, and one that failed when a redo took its dive away would say so
      // for that frame after an undo brought the dive back, which closes the screen.
      client.removeQueries({ queryKey: queryKeys.logData(), type: 'inactive' });
    },
  });
  return entry;
}

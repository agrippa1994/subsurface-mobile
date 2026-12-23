// AI-generated (Claude)
// Writing the logbook back to disk.
//
// The SSRF file is the source of truth, so nothing is a change until it is on
// disk - but rapid edits (a rating tapped three times, a field typed into) must
// not re-serialize the whole logbook once per keystroke. A mutation therefore
// only marks the log dirty and arms a timer; `flush()` writes immediately, and
// every editor calls it when it closes, so a force-quit cannot land in the
// window.
//
// This lives outside React and outside the query cache on purpose: it is a
// debounce over a file, not state a screen renders, and keeping it free of
// React Native imports keeps it reachable from the Node test suite.

import { saveToXML } from '../../modules/ssrf-core/src';
import { t } from '@/i18n';
import type { LogbookStamp } from '@/models/logbook-stamp';

const SAVE_DEBOUNCE_MS = 400;

/**
 * Everything below lives on one object kept on `globalThis`, because the
 * native divelog outlives this module: a Fast Refresh in development
 * re-evaluates the module, and fresh module state would forget the open
 * logbook, its pending change and the dives removed from it while the native
 * log still holds them. Keeping the identity here means a refresh changes
 * nothing - there is no "reattach" step that could guess wrong.
 */
type PersistState = {
  saveTimer: ReturnType<typeof setTimeout> | null;
  dirty: boolean;
  lastSaveError: unknown;
  /** Where `saveToXML` writes. Set by whoever loads a logbook. */
  target: string | null;
  /** Bumped by every change to the log, and by every load. */
  revision: number;
  /** Bumped by every load or close: which logbook is open. */
  session: number;
  removedIds: Set<number>;
  sessionListeners: Set<() => void>;
};

const holder = globalThis as typeof globalThis & { __ssrfPersist?: PersistState };
const state: PersistState = (holder.__ssrfPersist ??= {
  saveTimer: null,
  dirty: false,
  lastSaveError: null,
  target: null,
  revision: 0,
  session: 0,
  removedIds: new Set(),
  sessionListeners: new Set(),
});

/**
 * Which logbook this is, and in which state. Taken when something starts that will change
 * the log later: a review the diver reads, a queued request, an upload. Dive ids are good
 * only until the next load, even at the same path, so whatever names dives asks one of the
 * two questions below before it goes on.
 *
 * Before the first load, it is the stamp of the logbook that load will open.
 */
export function logbookStamp(): LogbookStamp {
  const unopened = state.target === null ? 1 : 0;
  return { session: state.session + unopened, revision: state.revision + unopened };
}

/** True while the logbook of the stamp is the open one, whatever has changed in it. */
export function sameLogbook(stamp: LogbookStamp): boolean {
  return state.target !== null && stamp.session === state.session;
}

/** True while nothing in the logbook has changed either. */
export function unchangedSince(stamp: LogbookStamp): boolean {
  return sameLogbook(stamp) && stamp.revision === state.revision;
}

/** The dives taken out of the open logbook since it was loaded. */
export function removedDives(): ReadonlySet<number> {
  return new Set(state.removedIds);
}

/** Told whenever another logbook is opened, or the open one closed. */
export function subscribeSession(listener: () => void): () => void {
  state.sessionListeners.add(listener);
  return () => {
    state.sessionListeners.delete(listener);
  };
}

export function recordRemovedDives(ids: readonly number[]) {
  for (const id of ids) state.removedIds.add(id);
}

/**
 * Points the debounce at a logbook. Passing null closes it: a change scheduled
 * while no logbook is open is reported as a save failure, not dropped.
 */
export function setPersistTarget(path: string | null): void {
  state.session++;
  state.revision++;
  state.removedIds.clear();
  state.target = path;
  for (const listener of state.sessionListeners) listener();
}

export function persistTarget(): string | null {
  return state.target;
}

/** True while a change is waiting for the disk. */
export function hasPendingChanges(): boolean {
  return state.dirty;
}

/** Marks the log dirty and arms the debounce. */
export function schedulePersist(): void {
  state.revision++;
  state.dirty = true;
  if (state.saveTimer !== null) {
    clearTimeout(state.saveTimer);
  }
  state.saveTimer = setTimeout(() => {
    state.saveTimer = null;
    persist();
  }, SAVE_DEBOUNCE_MS);
}

/** Native serialization is synchronous. Reporting an error never acknowledges a write. */
export async function flush(): Promise<void> {
  if (state.saveTimer !== null) clearTimeout(state.saveTimer);
  state.saveTimer = null;
  if (state.dirty) persist();
  if (state.lastSaveError !== null) throw state.lastSaveError;
}

export function lastPersistError(): unknown {
  return state.lastSaveError;
}

function persist(): void {
  try {
    if (state.target === null) throw new Error(t('errors.noLogbook'));
    saveToXML(state.target);
    state.dirty = false;
    state.lastSaveError = null;
  } catch (error) {
    state.lastSaveError = error;
  }
}

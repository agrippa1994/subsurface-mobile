// AI-generated (Claude)
// Writing the logbook back to disk.
//
// The SSRF file is the source of truth, so nothing is a change until it is on disk. A
// change marks the log (`markChanged`) and is written straight away (`flush`).
//
// A write that fails is a state of the log, not of the change that happened to ask for
// it: the change is in the log and stays there, and the next write takes it along. So the
// failure is kept here, whoever listens hears of it, and the root of the app offers to try
// again (src/hooks/use-logbook-saving.ts). Nobody has to report it for their own change.
//
// This lives outside React and outside the query cache on purpose, and free of React
// Native imports, so that the Node test suite reaches it.

import { saveToXML } from '../../modules/ssrf-core/src';
import { t } from '@/i18n';
import type { LogbookStamp } from '@/models/logbook-stamp';

/**
 * Everything below lives on one object kept on `globalThis`, because the
 * native divelog outlives this module: a Fast Refresh in development
 * re-evaluates the module, and fresh module state would forget the open
 * logbook, its pending change and the dives removed from it while the native
 * log still holds them. Keeping the identity here means a refresh changes
 * nothing - there is no "reattach" step that could guess wrong.
 */
type PersistState = {
  /** There is a change the file does not have. */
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
  failureListeners: Set<(error: unknown) => void>;
};

const holder = globalThis as typeof globalThis & { __ssrfPersist?: PersistState };
const state: PersistState = (holder.__ssrfPersist ??= {
  dirty: false,
  lastSaveError: null,
  target: null,
  revision: 0,
  session: 0,
  removedIds: new Set(),
  sessionListeners: new Set(),
  failureListeners: new Set(),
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

/** Told whenever the logbook could not be written. The change is still in the log. */
export function subscribeSaveFailures(listener: (error: unknown) => void): () => void {
  state.failureListeners.add(listener);
  return () => {
    state.failureListeners.delete(listener);
  };
}

export function recordRemovedDives(ids: readonly number[]) {
  for (const id of ids) state.removedIds.add(id);
}

/**
 * Says which file the log is written to. Passing null closes it: a change made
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

/** Marks that the log holds a change the file does not have yet. */
export function markChanged(): void {
  state.revision++;
  state.dirty = true;
}

/**
 * Writes what is not in the file yet. Rejects if that did not work, also when it was an
 * earlier change that could not be written: for a caller that must not be ahead of the
 * file. The listeners have heard of the failure by then.
 */
export async function flush(): Promise<void> {
  if (state.dirty) persist();
  if (state.lastSaveError !== null) throw state.lastSaveError;
}

export function lastPersistError(): unknown {
  return state.lastSaveError;
}

/** Native serialization is synchronous. */
function persist(): void {
  try {
    if (state.target === null) throw new Error(t('errors.noLogbook'));
    saveToXML(state.target);
    state.dirty = false;
    state.lastSaveError = null;
  } catch (error) {
    state.lastSaveError = error;
    for (const listener of state.failureListeners) listener(error);
  }
}

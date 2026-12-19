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

const SAVE_DEBOUNCE_MS = 400;

let saveTimer: ReturnType<typeof setTimeout> | null = null;
let dirty = false;
let lastSaveError: unknown = null;

/** Where `saveToXML` writes. Set by whoever loads a logbook. */
let target: string | null = null;
let revision = 0;
let session = 0;
const removedIds = new Set<number>();

/** Process-local ids are valid only until the next load, even at the same path. */
export function currentRevision() {
  return revision;
}

export function logbookRevision() {
  return { session, revision, removedIds: new Set(removedIds) };
}

export function recordRemovedDives(ids: readonly number[]) {
  for (const id of ids) removedIds.add(id);
}

let saving = false;
const listeners = new Set<() => void>();

function setSaving(next: boolean): void {
  if (saving === next) {
    return;
  }
  saving = next;
  for (const listener of listeners) {
    listener();
  }
}

/**
 * Points the debounce at a logbook. Passing null closes it: a change scheduled
 * while no logbook is open is reported as a save failure, not dropped.
 */
export function setPersistTarget(path: string | null): void {
  session++;
  revision++;
  removedIds.clear();
  target = path;
}

export function persistTarget(): string | null {
  return target;
}

/** True between the first unsaved mutation and the write completing. */
export function isSaving(): boolean {
  return saving;
}

export function subscribeSaving(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Marks the log dirty and arms the debounce. */
export function schedulePersist(): void {
  revision++;
  dirty = true;
  setSaving(true);
  if (saveTimer !== null) {
    clearTimeout(saveTimer);
  }
  saveTimer = setTimeout(() => {
    saveTimer = null;
    persist();
  }, SAVE_DEBOUNCE_MS);
}

/** Native serialization is synchronous. Reporting an error never acknowledges a write. */
export async function flush(): Promise<void> {
  if (saveTimer !== null) clearTimeout(saveTimer);
  saveTimer = null;
  if (dirty) persist();
  if (lastSaveError !== null) throw lastSaveError;
}

export function lastPersistError(): unknown {
  return lastSaveError;
}

function persist(): void {
  setSaving(true);
  try {
    if (target === null) throw new Error(t('errors.noLogbook'));
    saveToXML(target);
    dirty = false;
    lastSaveError = null;
  } catch (error) {
    lastSaveError = error;
  } finally {
    setSaving(false);
  }
}

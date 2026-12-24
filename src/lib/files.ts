// AI-generated (Claude)
// The files the app keeps for itself, read, written and removed at once.
//
// Everything here is done when it returns. `File.write` of expo-file-system is not: it
// returns a promise, and whoever reads, shares or moves the file next can find it empty or
// cut short.

import type { Directory, File } from 'expo-file-system';

/** Null when there is no such file. */
export function readText(file: File): string | null {
  return file.exists ? file.textSync() : null;
}

/** Puts `text` in place of what the file holds. Neither it nor its folder has to be there. */
export function writeText(file: File, text: string): void {
  makeParent(file);
  file.writeSync(text);
}

export function makeParent(file: File): void {
  file.parentDirectory.create({ intermediates: true, idempotent: true });
}

/** Removes it, and all that is in it, if it is there. */
export function discard(target: File | Directory): void {
  if (target.exists) {
    target.delete();
  }
}

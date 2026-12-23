// AI-generated (Claude)
// What a file is, as far as it decides what may be done with it. The one place this is
// told, in the one order that is safe: a shared dive is a logbook too, and opening it as
// one would replace the diver's own with a single dive.

import { isBackup } from '@/lib/logbook-file';
import type { SharedDive } from '@/models';
import { isLogbookName } from '@/models/transfer';

export type FileKind =
  /** The app's own ZIP, which replaces everything. */
  | { kind: 'backup' }
  | { kind: 'shared'; shared: SharedDive }
  /** Could be a whole logbook, by its name. */
  | { kind: 'logbook' }
  /** Dives to import. */
  | { kind: 'dives' };

export async function inspectFile(
  path: string,
  readShared: (path: string) => Promise<SharedDive | null>,
): Promise<FileKind> {
  // First, since reading it for a dive would take all of it into memory.
  if (isBackup(path)) return { kind: 'backup' };
  const shared = await readShared(path);
  if (shared) return { kind: 'shared', shared };
  return { kind: isLogbookName(fileName(path)) ? 'logbook' : 'dives' };
}

export function fileName(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1);
}

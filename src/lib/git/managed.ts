// AI-generated (Codex)
// The files of a logbook in a git repository: which there are, and whether two sets of
// them can be one book. Books are directories on disk here. Attachments can be hundreds
// of megabytes, so they are extracted, copied and compared natively, and only the JSON
// beside them is ever read into JS.
import { File, type Directory } from 'expo-file-system';
import { strFromU8, strToU8 } from 'fflate';

import type { FileChange } from '../../../modules/git-sync/src';
import { decodeConfigurations, decodeEquipment, limit, manifest } from '@/models/portable';
import { checkBook } from '../zip-file';

/** Writes the file at `path` in `commit` to `destination`; false when there is none. */
export type Extract = (commit: string, path: string, destination: File) => Promise<boolean>;

const dives = 'logbook.ssrf';
const JSON_LIMIT = 8 * 1024 * 1024;
const prefix = (path: string) => path.slice(0, path.lastIndexOf('/') + 1);

// Only the explicitly configured legacy filename may replace logbook.ssrf.
// Never use a path supplied by a remote manifest to choose a local destination.
export function gitManifest(bytes: Uint8Array, path: string, reading = false) {
  const filename = path.slice(prefix(path).length);
  if (
    !filename ||
    filename.includes('\\') ||
    filename.includes('\0') ||
    /^(manifest\.json|equipment\.json|configurations\.json|attachments)$/i.test(filename)
  )
    throw new Error('Reserved logbook path');
  if (filename === dives) return bytes;
  const value = JSON.parse(strFromU8(bytes));
  if (value.files.dives !== (reading ? filename : dives)) throw new Error('Different logbook path');
  value.files.dives = reading ? dives : filename;
  return strToU8(JSON.stringify(value, null, 2) + '\n');
}

export async function sameFile(a: File, b: File) {
  return a.size === b.size && (await a.digest('SHA-256')) === (await b.digest('SHA-256'));
}

const manifestOf = (book: Directory) => manifest(new File(book, 'manifest.json').bytesSync());

/** Whether `remote` is the same book. To merge its dives, all but the dives must match. */
export async function compatible(local: Directory, remote: Directory, merge: boolean) {
  const [ours, theirs] = [manifestOf(local), manifestOf(remote)];
  if (ours.id !== theirs.id) return false;
  if (!merge) return true;
  const paths = new Set(theirs.paths);
  if (ours.paths.length !== paths.size) return false;
  for (const path of ours.paths) {
    if (path === dives) continue;
    if (!paths.has(path) || !(await sameFile(new File(local, path), new File(remote, path))))
      return false;
  }
  return true;
}

/** Whether a book holds nothing but, perhaps, dives. */
export function onlyDives(book: Directory) {
  const { paths } = manifestOf(book);
  if (paths.length !== 4) return false;
  const { configurations, packing } = decodeConfigurations(
    new File(book, 'configurations.json').bytesSync(),
  );
  const equipment = decodeEquipment(new File(book, 'equipment.json').bytesSync(), paths);
  return !configurations.length && !packing.length && !equipment.length;
}

/** The small files of a commit, read through `scratch`. */
export function reader(extract: Extract, scratch: File) {
  return async (commit: string, path: string) => {
    try {
      if (!(await extract(commit, path, scratch))) return null;
      if (scratch.size > JSON_LIMIT) throw new Error('Incomplete or oversized logbook');
      return scratch.bytesSync();
    } finally {
      if (scratch.exists) scratch.delete();
    }
  };
}
type Read = ReturnType<typeof reader>;

/** A commit without a manifest must have none of the files that belong with one. */
export async function refuseUnmanaged(read: Read, commit: string, path: string) {
  for (const name of ['equipment.json', 'configurations.json']) {
    if (await read(commit, prefix(path) + name))
      throw new Error('Unmanaged file: ' + prefix(path) + name);
  }
}

/**
 * Lays the book of `commit` out in `book`, with `logbook` as its dives. False when the
 * commit holds only a logbook, as desktop Subsurface or an older version of the app wrote it.
 */
export async function remoteBook(
  extract: Extract,
  read: Read,
  commit: string,
  path: string,
  logbook: File | null,
  book: Directory,
) {
  const root = prefix(path);
  const committed = await read(commit, root + 'manifest.json');
  if (!committed) {
    await refuseUnmanaged(read, commit, path);
    return false;
  }
  if (!logbook) throw new Error('Missing logbook');
  const bytes = gitManifest(committed, path, true);
  if (book.exists) book.delete();
  book.create();
  new File(book, 'manifest.json').writeSync(bytes);
  logbook.copySync(new File(book, dives));
  let size = bytes.length + logbook.size;
  for (const name of manifest(bytes).paths) {
    if (name === 'manifest.json' || name === dives) continue;
    const file = new File(book, name);
    if (!file.parentDirectory.exists) file.parentDirectory.create({ intermediates: true });
    if (!(await extract(commit, root + name, file)) || (size += file.size) > limit)
      throw new Error('Incomplete or oversized logbook');
  }
  checkBook(book);
  return true;
}

/** What to commit beside the dives. */
export async function additionalFiles(
  read: Read,
  parent: string | undefined,
  path: string,
  source: string,
  book: { id: string; paths: readonly string[] },
): Promise<FileChange[]> {
  const root = prefix(path);
  const local = prefix(source);
  const prior = parent ? await read(parent, root + 'manifest.json') : null;
  const previous = prior ? manifest(gitManifest(prior, path, true)) : null;
  if (previous && previous.id !== book.id) throw new Error('Different logbook');
  const changes: FileChange[] = [];
  for (const name of book.paths) {
    if (name === dives) continue;
    if (root + name === path || path.startsWith(root + name + '/'))
      throw new Error('Reserved logbook path');
    if (parent && !previous?.paths.includes(name) && (await read(parent, root + name)))
      throw new Error('Unmanaged file: ' + root + name);
    changes.push({ pathInRepo: root + name, source: local + name });
  }
  for (const name of previous?.paths ?? []) {
    if (!book.paths.includes(name)) changes.push({ pathInRepo: root + name, source: null });
  }
  return changes;
}

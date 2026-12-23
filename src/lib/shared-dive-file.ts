// AI-generated (Claude)
// A dive another diver shared, while it is in the editor. The file it came in is not the
// app's to keep, so the editor reads a copy, and its route says which.

import { Directory, File, Paths } from 'expo-file-system';

import { fromNativePath, toNativePath } from '@/lib/native-path';

const NAME = /^[0-9a-f]{32}$/;

const folder = () => new Directory(Paths.cache, 'shared-dives');

/** Copies the file. The name is that of its contents: one file is one name. */
export function keepSharedDive(path: string): string {
  const source = new File(fromNativePath(path));
  const name = source.md5;
  if (!name) throw new Error(`Cannot read ${path}`);
  if (!folder().exists) folder().create({ intermediates: true });
  const copy = new File(folder(), name);
  if (!copy.exists) source.copySync(copy);
  return name;
}

/** Where the copy is. A route can be anything, so anything but a name is refused. */
export function sharedDivePath(name: string): string {
  if (!NAME.test(name)) throw new Error('Not a shared dive');
  return toNativePath(new File(folder(), name).uri);
}

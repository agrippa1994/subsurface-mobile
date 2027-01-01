// AI-generated (Claude)
// The files of the core (core/host.ts) over expo-file-system, whose calls here answer at once.
//
// The core has plain paths, expo-file-system file:// URIs. A name may hold any character, `#`
// and `%` included, so each part is encoded; see src/lib/native-path.ts in the app.

import { Directory, File } from 'expo-file-system';

import type { CoreFiles } from './core/host';

const uriOf = (path: string): string =>
  'file://' + path.split('/').map(encodeURIComponent).join('/');
const fileAt = (path: string): File => new File(uriOf(path));

/**
 * `replaceFile` is rename(2), from the native module: it puts the new file in the place of the
 * old one in a single step. expo-file-system has nothing like it. With `overwrite` it deletes
 * the old file first, and a crash in between would leave no logbook but a temporary one.
 */
export function createCoreFiles(replaceFile: (from: string, to: string) => void): CoreFiles {
  return {
    read: (path) => fileAt(path).bytesSync(),
    write: (path, contents) => fileAt(path).writeSync(contents),
    createFolder: (path) => {
      const folder = new Directory(uriOf(path));
      if (!folder.exists) folder.create({ intermediates: true });
    },
    rename: replaceFile,
    copy: (from, to) => fileAt(from).copySync(fileAt(to), { overwrite: true }),
    remove: (path) => fileAt(path).delete(),
    exists: (path) => fileAt(path).exists,
  };
}

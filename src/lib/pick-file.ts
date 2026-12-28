// AI-generated (Claude)
// Letting the user pick a file, wherever one is brought into the app.
//
// What is picked may live in another app's container or in iCloud, where it can go away or
// be unreadable, so the system makes a copy in the app's cache and that is what is read. The
// copy is the app's to remove: a private key must not stay behind, and logbooks pile up.

import { getDocumentAsync } from 'expo-document-picker';
import { File } from 'expo-file-system';

import { discard } from './files';

/** The copy of the file the user picked, for the caller to remove, or null if none was. */
export async function pickFile(
  type: string | string[],
): Promise<{ file: File; name: string } | null> {
  const picked = await getDocumentAsync({ type, copyToCacheDirectory: true, multiple: false });
  if (picked.canceled) {
    return null;
  }
  const { uri, name } = picked.assets[0];
  return { file: new File(uri), name };
}

/**
 * What `read` makes of the file the user picked, or null if none was. The copy is gone
 * afterwards, whatever came of it.
 */
export async function withPickedFile<T>(
  type: string | string[],
  read: (file: File) => T | Promise<T>,
): Promise<T | null> {
  const picked = await pickFile(type);
  if (picked === null) {
    return null;
  }
  try {
    return await read(picked.file);
  } finally {
    discard(picked.file);
  }
}

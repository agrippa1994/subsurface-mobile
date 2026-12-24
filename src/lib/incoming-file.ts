// AI-generated (Claude)
// A file the OS gave the app ("Open in...", AirDrop, a tapped attachment).

import { Directory, File, Paths } from 'expo-file-system';

import { copyContentUri } from '../../modules/ssrf-core/src';
import { fromNativePath, toNativePath } from '@/lib/native-path';
import { discard } from './files';

export type IncomingFile = {
  /** Where the core can read it. */
  path: string;
  /** Removes the copy that was made for the app, if there is one. */
  discard: () => void;
};

export async function receiveFile(uri: string): Promise<IncomingFile> {
  const { path, copy } = uri.startsWith('content://')
    ? await copyFromProvider(uri)
    : { path: toNativePath(uri), copy: inboxCopy(uri) };
  return {
    path,
    discard: () => {
      if (copy) discard(copy);
    },
  };
}

async function copyFromProvider(uri: string): Promise<{ path: string; copy: File | Directory }> {
  const path = await copyContentUri(uri);
  const file = new File(fromNativePath(path));
  const parent = file.parentDirectory;
  const root = new Directory(Paths.cache, 'incoming');
  // Older clients put every copy directly in the shared incoming directory.
  const own = parent.parentDirectory.uri === root.uri && /^[a-f0-9-]{36}$/.test(parent.name);
  return { path, copy: own ? parent : file };
}

/** iOS puts what another app sends into the Inbox, and leaves it there. */
function inboxCopy(uri: string): File | null {
  const inbox = toNativePath(Paths.document.uri).replace(/\/$/, '') + '/Inbox/';
  return toNativePath(uri).startsWith(inbox) ? new File(uri) : null;
}

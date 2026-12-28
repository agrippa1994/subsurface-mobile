// AI-generated (Claude)
// The files attached to equipment, on disk: where they are, and what they are. The diver
// attaches them by hand (pick-attachment.ts) and an MCP client by upload
// (mcp/attachments.ts), under the same rules (models/attachments.ts).

import { File, FileMode } from 'expo-file-system';

import {
  attachmentType,
  SIGNATURE_BYTES,
  type AttachmentKind,
  type AttachmentType,
} from '@/models/attachments';
import { bookDirectory } from './logbook-file';

/** The file behind a path the equipment lists. */
export function attachmentFile(path: string): File {
  return new File(bookDirectory(), path);
}

/** What a file is, as an attachment of that kind. Null if it cannot be one. */
export function typeOfFile(file: File, kind: AttachmentKind): AttachmentType | null {
  const handle = file.open(FileMode.ReadOnly);
  try {
    return attachmentType(handle.readBytesSync(Math.min(SIGNATURE_BYTES, file.size)), kind);
  } finally {
    handle.close();
  }
}

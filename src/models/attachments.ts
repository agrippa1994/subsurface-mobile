// AI-generated (Claude)
// The files attached to equipment: photos of an item, and receipts for it. Each kind has a
// folder of its own in the book, and that is what tells them apart.

import type { Equipment } from './inventory';

export type AttachmentKind = 'photo' | 'receipt';
export type AttachmentType = 'jpg' | 'png' | 'pdf';

/** What one may take. The book as a whole has a limit too (book-format.ts). */
export const MAX_ATTACHMENT_BYTES = 32 * 1024 * 1024;

const FOLDERS: Readonly<Record<AttachmentKind, string>> = {
  photo: 'attachments/equipment/',
  receipt: 'attachments/receipts/',
};
const KINDS = Object.keys(FOLDERS) as AttachmentKind[];

/** Where in the book a file of that name goes. */
export function attachmentPath(kind: AttachmentKind, name: string): string {
  return FOLDERS[kind] + name;
}

/** Null for a file of the book that is not the equipment's. */
export function attachmentKind(path: string): AttachmentKind | null {
  return KINDS.find((kind) => path.startsWith(FOLDERS[kind])) ?? null;
}

export function attachmentsOf(item: Pick<Equipment, 'files'>, kind: AttachmentKind): string[] {
  return (item.files ?? []).filter((path) => attachmentKind(path) === kind);
}

const SIGNATURES: readonly [AttachmentType, readonly number[]][] = [
  ['jpg', [0xff, 0xd8, 0xff]],
  ['png', [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]],
  ['pdf', [0x25, 0x50, 0x44, 0x46, 0x2d]],
];
/** As much of a file as `attachmentType` has to see. */
export const SIGNATURE_BYTES = 8;

/** What a file is, by how it begins: its name may say anything. Null if it cannot be attached. */
export function attachmentType(head: Uint8Array, kind: AttachmentKind): AttachmentType | null {
  const type = SIGNATURES.find(([, bytes]) => bytes.every((byte, i) => head[i] === byte))?.[0];
  return type === undefined || (type === 'pdf' && kind !== 'receipt') ? null : type;
}

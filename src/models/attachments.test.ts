// AI-generated (Claude)
import { expect, it } from 'vitest';

import { attachmentKind, attachmentPath, attachmentsOf, attachmentType } from './attachments';

const starts = (...bytes: number[]) => new Uint8Array([...bytes, ...Array(8).fill(0)]);
const JPEG = starts(0xff, 0xd8, 0xff);
const PNG = starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
const PDF = starts(...new TextEncoder().encode('%PDF-1.7'));

it('tells photos from receipts by their folder', () => {
  const files = [
    attachmentPath('photo', 'a.jpg'),
    attachmentPath('receipt', 'b.pdf'),
    'attachments/certificates/c.p12',
  ];
  expect(files.map(attachmentKind)).toEqual(['photo', 'receipt', null]);
  expect(attachmentsOf({ files }, 'photo')).toEqual(['attachments/equipment/a.jpg']);
  expect(attachmentsOf({ files }, 'receipt')).toEqual(['attachments/receipts/b.pdf']);
  expect(attachmentsOf({}, 'photo')).toEqual([]);
});

it('takes a file for what it begins with, and a PDF only for a receipt', () => {
  expect([JPEG, PNG, PDF].map((head) => attachmentType(head, 'receipt'))).toEqual(['jpg', 'png', 'pdf']);
  expect([JPEG, PNG, PDF].map((head) => attachmentType(head, 'photo'))).toEqual(['jpg', 'png', null]);
  expect(attachmentType(starts(0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70), 'photo')).toBeNull();
  expect(attachmentType(new Uint8Array(2), 'receipt')).toBeNull();
});

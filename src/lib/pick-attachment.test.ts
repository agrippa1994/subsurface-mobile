// AI-generated (Claude)
// Picking something to attach, on a real file system: what it becomes, and what is refused.

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { pickAttachment } from './pick-attachment';

const root = vi.hoisted(() => ({ path: '' }));
const mock = vi.hoisted(() => ({
  gallery: vi.fn(),
  document: vi.fn(),
  decode: vi.fn(),
  save: vi.fn(),
  release: vi.fn(),
  close: vi.fn(),
}));
vi.mock('expo', async () => ({ uuid: { v4: (await import('node:crypto')).randomUUID } }));
vi.mock('expo-file-system', async () =>
  (await import('../../tests/harness/filesystem')).filesystem(root),
);
vi.mock('expo-document-picker', () => ({ getDocumentAsync: mock.document }));
vi.mock('expo-image-picker', () => ({ launchImageLibraryAsync: mock.gallery }));
vi.mock('expo-image-manipulator', () => ({
  ImageManipulator: { manipulate: mock.decode },
  SaveFormat: { JPEG: 'jpeg' },
}));

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5]);
function onDisk(name: string, bytes: Uint8Array | string) {
  const uri = join(root.path, name);
  writeFileSync(uri, bytes);
  return { name, uri };
}
beforeEach(() => {
  root.path = mkdtempSync(join(tmpdir(), 'attach-'));
  vi.resetAllMocks();
  mock.decode.mockReturnValue({
    renderAsync: async () => ({ saveAsync: mock.save, release: mock.release }),
    release: mock.close,
  });
  mock.save.mockImplementation(async () => onDisk('encoded.jpg', JPEG));
});
afterEach(() => rmSync(root.path, { recursive: true, force: true }));

it.each(['files', 'photos'] as const)('attaches a JPEG of what comes from %s', async (source) => {
  const original = onDisk('original.heic', 'heic');
  (source === 'photos' ? mock.gallery : mock.document).mockResolvedValue({ assets: [original] });
  const picked = await pickAttachment(source);
  expect(picked?.path).toMatch(/^attachments\/equipment\/[0-9a-f-]{36}\.jpg$/);
  expect(picked?.file.uri).toBe(join(root.path, 'encoded.jpg'));
  expect(mock.decode).toHaveBeenCalledWith(original.uri, { maxWidth: 2560, maxHeight: 2560 });
  expect(mock.save).toHaveBeenCalledWith({ format: 'jpeg', compress: 0.88 });
  expect(mock.release).toHaveBeenCalledOnce();
  expect(mock.close).toHaveBeenCalledOnce();
});

it('leaves a receipt as it is, but one only a phone can read', async () => {
  const pdf = onDisk('receipt.PDF', '%PDF-1.7 ...');
  mock.document.mockResolvedValue({ assets: [pdf] });
  const receipt = await pickAttachment('receipt');
  expect(receipt?.path).toMatch(/^attachments\/receipts\/[0-9a-f-]{36}\.pdf$/);
  expect(receipt?.file.uri).toBe(pdf.uri);
  expect(mock.decode).not.toHaveBeenCalled();
  mock.document.mockResolvedValue({ assets: [onDisk('receipt.heic', '....ftypheic')] });
  expect((await pickAttachment('receipt'))?.path).toMatch(/\.jpg$/);
});

it('attaches nothing when nothing was picked', async () => {
  mock.gallery.mockResolvedValue({ canceled: true });
  mock.document.mockResolvedValue({ canceled: true });
  await expect(pickAttachment('photos')).resolves.toBeNull();
  await expect(pickAttachment('receipt')).resolves.toBeNull();
});

it('refuses what is no picture, and what is too large', async () => {
  mock.gallery.mockResolvedValue({ assets: [onDisk('img.png', 'x')] });
  mock.save.mockResolvedValue(onDisk('broken.jpg', 'not a picture'));
  await expect(pickAttachment('photos')).rejects.toThrow('neither a picture');
  mock.document.mockResolvedValue({ assets: [onDisk('huge.pdf', Buffer.alloc(33 * 1024 * 1024, '%PDF-'))] });
  await expect(pickAttachment('receipt')).rejects.toThrow('too large');
});

it('releases the decoded image when it cannot be encoded', async () => {
  mock.gallery.mockResolvedValue({ assets: [onDisk('img.png', 'x')] });
  mock.save.mockRejectedValue(new Error('disk'));
  await expect(pickAttachment('photos')).rejects.toThrow('disk');
  expect(mock.release).toHaveBeenCalledOnce();
  expect(mock.close).toHaveBeenCalledOnce();
});

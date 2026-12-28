// AI-generated (Claude)
// Picking a file, on a real file system: what stays behind afterwards.

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { pickFile, withPickedFile } from './pick-file';

const root = vi.hoisted(() => ({ path: '' }));
const picker = vi.hoisted(() => vi.fn());
vi.mock('expo-document-picker', () => ({ getDocumentAsync: picker }));
vi.mock('expo-file-system', async () =>
  (await import('../../tests/harness/filesystem')).filesystem(root),
);

let uri = '';
beforeEach(() => {
  root.path = mkdtempSync(join(tmpdir(), 'pick-'));
  uri = join(root.path, 'key');
  writeFileSync(uri, 'secret');
  picker.mockReset().mockResolvedValue({ canceled: false, assets: [{ uri, name: 'id_ed25519' }] });
});
afterEach(() => rmSync(root.path, { recursive: true, force: true }));

it('hands over the copy and removes it once it was used', async () => {
  await expect(withPickedFile('*/*', (file) => file.textSync())).resolves.toBe('secret');
  expect((await pickFile('*/*'))?.file.exists).toBe(false);
});

it('removes the copy when it could not be used, and says why', async () => {
  const use = vi.fn(async () => {
    throw new Error('not a key');
  });
  await expect(withPickedFile('*/*', use)).rejects.toThrow('not a key');
  expect((await pickFile('*/*'))?.file.exists).toBe(false);
});

it('answers null for nothing picked', async () => {
  picker.mockResolvedValue({ canceled: true });
  const use = vi.fn();
  await expect(withPickedFile('*/*', use)).resolves.toBeNull();
  await expect(pickFile('*/*')).resolves.toBeNull();
  expect(use).not.toHaveBeenCalled();
});

// The system has one picker at a time, and refuses a second.
it('passes on a picker that could not be opened', async () => {
  picker.mockRejectedValue(new Error('Different document picking in progress'));
  await expect(withPickedFile('*/*', vi.fn())).rejects.toThrow('in progress');
});

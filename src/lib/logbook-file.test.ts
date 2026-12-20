// AI-generated (Codex)
import { afterEach, expect, it, vi } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync, readFileSync, renameSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strToU8, zipSync } from 'fflate';
import { File } from 'expo-file-system';
import {
  exportBackup,
  isBackup,
  readBackup,
  ensureLogbook,
  readSnapshot,
  restore,
  stage,
} from './logbook-file';
import { archive, snapshot, validate } from './portable';

const root = vi.hoisted(() => ({ path: '' }));
vi.mock('expo', async () => ({ uuid: { v4: (await import('node:crypto')).randomUUID } }));
vi.mock('expo-file-system', async () =>
  (await import('../../tests/harness/filesystem')).filesystem(root),
);
afterEach(() => rmSync(root.path, { recursive: true, force: true }));
function migrate() {
  root.path = mkdtempSync(join(tmpdir(), 'portable-'));
  writeFileSync(join(root.path, 'logbook.ssrf'), 'original');
  writeFileSync(join(root.path, 'private-key'), 'secret');
  ensureLogbook();
  return readSnapshot();
}
it('migrates once, preserves bytes and excludes unrelated files', () => {
  const original = migrate();
  expect(readFileSync(ensureLogbook(), 'utf8')).toBe('original');
  expect(validate(readSnapshot()).id).toBe(validate(original).id);
  expect(Object.keys(original)).toHaveLength(4);
});
it('rolls back a failed branch advance and recovers interrupted swaps on startup', async () => {
  const original = migrate();
  const next = snapshot('12345678-1234-4123-a123-123456789abc', strToU8('replacement'));
  const install = (source: string) => readFileSync(source, 'utf8');
  const publish = vi.fn(async (_value: string) => {});
  await expect(
    restore(next, install, publish, async () => {
      throw new Error('branch');
    }),
  ).rejects.toThrow('branch');
  expect(publish).toHaveBeenCalledWith('original');
  expect(readSnapshot()).toEqual(original);
  stage(next);
  renameSync(join(root.path, 'logbook'), join(root.path, 'logbook-previous'));
  renameSync(join(root.path, 'logbook-staging'), join(root.path, 'logbook'));
  ensureLogbook();
  expect(readSnapshot()).toEqual(original);
  await restore(next, install, publish);
  expect(readSnapshot()).toEqual(next);
});

it('recognizes a complete backup without taking over other ZIP imports', () => {
  const original = migrate();
  const path = join(root.path, 'incoming.zip');
  writeFileSync(path, archive(original));
  expect(isBackup(path)).toBe(true);
  expect({ ...readBackup(path) }).toEqual(original);
  writeFileSync(path, zipSync({ 'dive.xml': strToU8('<dive/>') }));
  expect(isBackup(path)).toBe(false);
});

it('streams multiple chunks in both directions and rejects corruption before installation', async () => {
  const original = migrate();
  const bytes = new Uint8Array(1100000);
  bytes[1099999] = 42;
  const files = snapshot(validate(original).id, original['logbook.ssrf'], [], [], {
    'attachments/receipts/a.pdf': bytes,
  });
  const zip = new File(root.path, 'backup.zip');
  const install = vi.fn(() => true);
  const publish = async () => {};
  await restore(files, install, publish);
  await exportBackup(zip);
  expect({ ...readBackup(zip.uri) }['attachments/receipts/a.pdf'].at(-1)).toBe(42);
  await restore(original, install, publish);
  await restore(zip, install, publish);
  expect(readSnapshot()['attachments/receipts/a.pdf'].at(-1)).toBe(42);
  const damaged = zip.bytesSync();
  damaged[700000] ^= 1;
  zip.writeSync(damaged);
  install.mockClear();
  await expect(restore(zip, install, publish)).rejects.toThrow();
  expect(install).not.toHaveBeenCalled();
});

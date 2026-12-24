// AI-generated (Claude)
// The small files of the app, on a real file system: each is there, whole, on the next line.

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { File, Paths } from 'expo-file-system';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { clearDiagnostics, readDiagnostics, recordProblem } from './diagnostics';
import { discard, readText, writeText } from './files';
import { readConfig, updateConfig } from './git/store';

const root = vi.hoisted(() => ({ path: '' }));
vi.mock('expo-file-system', async () =>
  (await import('../../tests/harness/filesystem')).filesystem(root),
);
vi.mock('expo-secure-store', () => ({ WHEN_UNLOCKED_THIS_DEVICE_ONLY: 1 }));

beforeEach(() => {
  root.path = mkdtempSync(join(tmpdir(), 'files-'));
});
afterEach(() => rmSync(root.path, { recursive: true, force: true }));

it('writes a file and the folder it goes in, and replaces what was there', () => {
  const file = new File(Paths.document, 'a', 'b', 'notes.txt');
  expect(readText(file)).toBeNull();
  writeText(file, 'a longer first text');
  writeText(file, 'short');
  expect(readText(file)).toBe('short');
  discard(file);
  discard(file);
  expect(readText(file)).toBeNull();
});

it('keeps every failure of a quick succession', () => {
  expect(recordProblem('error', new Error('first'))).not.toBeNull();
  expect(recordProblem('crash', new Error('second'))).not.toBeNull();
  expect(readDiagnostics()).toMatch(/first[\s\S]*second/);
  clearDiagnostics();
  expect(readDiagnostics()).toBe('');
});

it('has a trusted host key in place for the sync that follows at once', () => {
  updateConfig((config) => ({ ...config, knownHosts: { 'example.org:22': 'SHA256:new' } }));
  expect(readConfig().knownHosts).toEqual({ 'example.org:22': 'SHA256:new' });
});

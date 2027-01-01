// AI-generated (Claude)
// macOS integration test using the production bridge and a disposable local remote.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { call } from '../modules/ssrf-core/src/core/api/api';
import { setCoreFiles } from '../modules/ssrf-core/src/core/host';
import { fixture, tempDir } from './harness/fixtures';
import { nodeFiles } from './harness/node-files';
import { readBook } from './harness/filesystem';
import { SsrfHost } from './harness/ssrf-host';
import { runSync } from '@/lib/git/sync';
import { syncDeps } from '@/queries/git-sync-deps';
import { ensureLogbook } from '@/lib/logbook-file';
import { snapshot, validate } from '@/models/book-format';
import { DEFAULT_GIT_SYNC_CONFIG } from '@/models/git/sync-config';

const root = vi.hoisted(() => ({ path: '', binary: '' }));
vi.mock('expo', async () => ({ uuid: { v4: (await import('node:crypto')).randomUUID } }));
vi.mock('expo-device', () => ({}));
vi.mock('expo-file-system', async () => (await import('./harness/filesystem')).filesystem(root));
vi.mock('@/lib/git/store', () => ({}));
vi.mock('@/lib/logbook-history', () => ({}));
vi.mock('@/lib/logbook-persist', () => ({
  flush: async () => {},
  logbookStamp: () => 0,
  unchangedSince: () => true,
}));
vi.mock('@/lib/logbook-load', () => ({
  ensureLogbookLoaded: async () => ({ path: ensureLogbook() }),
}));
vi.mock('@/queries/logbook-mutations', () => ({ adoptLogbook: async () => {} }));
vi.mock('../modules/git-sync/src/GitSyncModule', () => ({
  default: {
    call: async (method: string, argsJson: string) =>
      execFileSync(root.binary, [root.path + '/repo.git', method, argsJson], {
        encoding: 'utf8',
        stdio: 'pipe',
      }),
  },
}));
function core(method: string, args: object) {
  const reply = JSON.parse(call(method, JSON.stringify(args)));
  if (!reply.ok) throw Error(reply.error);
  return reply.result;
}
vi.mock('../modules/ssrf-core/src', () => ({
  listDives: () => Array(core('loadFromXML', { path: ensureLogbook() }).dives),
  listDiveSites: () => [],
  withLogbookReplacement: async (
    _: string,
    work: (install: (source: string, path: string) => unknown) => Promise<void>,
  ) => work((source, path) => core('replaceLogbook', { source, path, preserveBytes: true })),
}));

const prefix = process.env.LIBGIT2_PREFIX ?? '/opt/homebrew/opt/libgit2';
const enabled = process.platform === 'darwin' && existsSync(prefix + '/include/git2.h');
let workspace: string;
setCoreFiles(nodeFiles);
beforeAll(() => {
  if (!enabled) return;
  workspace = tempDir('git-migration-');
  root.binary = join(workspace, 'bridge');
  execFileSync('/usr/bin/clang++', [
    '-std=c++20',
    '-fobjc-arc',
    '-Wall',
    '-Werror',
    '-Imodules/git-sync/ios',
    '-Imodules/git-sync/cpp',
    '-Imodules/ssrf-core/dc/third_party',
    '-I' + prefix + '/include',
    'modules/git-sync/cpp/git-sync-core.cpp',
    'modules/git-sync/cpp/git-sync-call.cpp',
    'modules/git-sync/ios/GitSyncBridge.mm',
    'tests/harness/git-bridge.mm',
    '-framework',
    'Foundation',
    '-L' + prefix + '/lib',
    '-lgit2',
    '-o',
    root.binary,
  ]);
});
afterAll(() => {
  if (workspace) rmSync(workspace, { recursive: true, force: true });
});

it.skipIf(!enabled).each(['logbook.ssrf', 'books/old.xml'])(
  'migrates %s across existing and new devices',
  async (pathInRepo) => {
    const base = join(workspace, pathInRepo.replace('/', '-'));
    const desktop = join(base, 'desktop'),
      url = join(base, 'remote.git');
    mkdirSync(desktop, { recursive: true });
    const git = (...args: string[]) =>
      execFileSync(
        'git',
        [
          '-c',
          'user.name=Test',
          '-c',
          'user.email=test@example.invalid',
          '-c',
          'commit.gpgsign=false',
          '-c',
          'core.hooksPath=/dev/null',
          ...args,
        ],
        { cwd: desktop, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
      ).trim();
    git('init', '--bare', '-b', 'main', url);
    git('init', '-b', 'main');
    const original = readFileSync(fixture('test0b.xml'));
    const file = join(desktop, pathInRepo);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, original);
    writeFileSync(join(desktop, 'README'), 'keep');
    const push = () => {
      git('add', '.');
      git('commit', '-m', 'desktop');
      git('push', url, 'main');
    };
    push();
    const legacy = git('rev-parse', 'HEAD');
    // A device with an existing private bare repo and the pre-upgrade working file.
    const linked = join(base, 'linked');
    mkdirSync(linked);
    git('clone', '--bare', url, join(linked, 'repo.git'));
    writeFileSync(join(linked, 'logbook.ssrf'), original);
    const changed = join(base, 'changed');
    mkdirSync(changed);
    git('clone', '--bare', url, join(changed, 'repo.git'));
    const localEdit = Buffer.concat([original, Buffer.from('\n\n')]);
    writeFileSync(join(changed, 'logbook.ssrf'), localEdit);
    const config = { ...DEFAULT_GIT_SYNC_CONFIG, url, pathInRepo };
    const sync = async (device: string) => {
      root.path = join(base, device);
      mkdirSync(root.path, { recursive: true });
      return runSync(
        'sync',
        config,
        { url, privateKey: '' },
        { update: 'update', merge: 'merge' },
        syncDeps(new QueryClient()),
      );
    };
    expect((await sync('one')).head).toBe(legacy);
    expect(readFileSync(ensureLogbook())).toEqual(original);
    const id = validate(readBook(join(root.path, 'logbook'))).id;
    const attachment = 'attachments/receipts/a.pdf';
    const item = '12345678-1234-4123-a123-123456789abc';
    const files = snapshot(
      id,
      original,
      [{ id: item, name: 'Tank' }],
      [{ id, name: 'Travel', itemIds: [item] }],
      { [attachment]: new Uint8Array([0, 255, 1]) },
    );
    for (const [name, bytes] of Object.entries(files)) {
      const target = join(root.path, 'logbook', name);
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, bytes);
    }
    const migrated = await sync('one');
    expect(migrated.pushed).toBe(true);
    git('pull', '--ff-only', url, 'main');
    expect(git('rev-parse', 'HEAD^')).toBe(legacy);
    const prefix = pathInRepo.slice(0, pathInRepo.lastIndexOf('/') + 1);
    expect(git('ls-tree', '-r', '--name-only', 'HEAD').split('\n')).toEqual(
      [
        'README',
        ...Object.keys(files).map((n) => (n === 'logbook.ssrf' ? pathInRepo : prefix + n)),
      ].sort(),
    );
    expect(readFileSync(file)).toEqual(original);
    expect((await sync('two')).head).toBe(migrated.head);
    expect(readBook(join(root.path, 'logbook'))).toEqual({ ...files, 'logbook.ssrf': new Uint8Array(original) });
    expect((await sync('two')).outcome).toBe('up-to-date');
    const desktopCore = new SsrfHost();
    try {
      await desktopCore.loadFromXML(file);
      const [dive] = await desktopCore.listDives();
      await desktopCore.updateDive(dive.id, { notes: 'Edited on desktop' });
      await desktopCore.saveToXML(file);
    } finally {
      await desktopCore.close();
    }
    const edited = readFileSync(file);
    expect(edited.toString()).toContain('Edited on desktop');
    push();
    expect((await sync('one')).outcome).toBe('received');
    expect(readFileSync(ensureLogbook())).toEqual(edited);
    expect(readBook(join(root.path, 'logbook'))[attachment]).toEqual(files[attachment]);
    expect(validate(readBook(join(root.path, 'logbook'))).id).toBe(id);
    expect((await sync('one')).outcome).toBe('up-to-date');
    // A real ref lock makes libgit2 reject the fast-forward after staging.
    const lock = join(linked, 'repo.git/refs/heads/main.lock');
    writeFileSync(lock, 'busy');
    await expect(sync('linked')).rejects.toThrow();
    expect(readFileSync(ensureLogbook())).toEqual(original);
    expect(git('--git-dir=' + join(linked, 'repo.git'), 'rev-parse', 'main')).toBe(legacy);
    rmSync(lock);
    expect((await sync('linked')).outcome).toBe('received');
    expect(readFileSync(ensureLogbook())).toEqual(edited);
    expect(validate(readBook(join(root.path, 'logbook'))).id).toBe(id);
    expect(readBook(join(root.path, 'logbook'))[attachment]).toEqual(files[attachment]);
    const head = git('rev-parse', 'HEAD');
    await expect(sync('changed')).rejects.toThrow(/identity/);
    expect(readFileSync(ensureLogbook())).toEqual(localEdit);
    expect(git('--git-dir=' + url, 'rev-parse', 'main')).toBe(head);
    rmSync(join(desktop, prefix, attachment));
    push();
    await expect(sync('linked')).rejects.toThrow(/Incomplete/);
    expect(readBook(join(root.path, 'logbook'))[attachment]).toEqual(files[attachment]);
    expect(git('--git-dir=' + join(linked, 'repo.git'), 'rev-parse', 'main')).toBe(head);
    git('--git-dir=' + url, 'fsck', '--strict');
  },
);

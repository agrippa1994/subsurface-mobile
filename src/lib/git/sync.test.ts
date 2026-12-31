// AI-generated (Claude)
// The sync's sequencing against an in-memory repository and server.
//
// A logbook here is a set of lines (one per "dive"), and merging two is their
// union - the shape of what the core's import does, without the core.

import { beforeEach, describe, expect, test } from 'vitest';

import type { Remote } from '../../../modules/git-sync/src';
import { DEFAULT_GIT_SYNC_CONFIG, type GitSyncConfig } from '../../models/git/sync-config';
import type { SyncMode } from '../../models/git/sync-plan';
import { runSync, type SyncDeps } from './sync';

type Commit = { id: string; parents: string[]; files: Record<string, string> };

const PATH = 'logbook.ssrf';

const config: GitSyncConfig = { ...DEFAULT_GIT_SYNC_CONFIG, url: 'git@host:repo.git' };
const remote: Remote = { url: config.url, privateKey: 'key' };
const messages = { update: 'update', merge: 'merge' };

function lines(text: string | undefined): string[] {
  return (text ?? '').split('\n').filter((line) => line !== '');
}

function logbook(...dives: string[]): string {
  return [...new Set(dives)]
    .sort()
    .map((dive) => `${dive}\n`)
    .join('');
}

class World {
  commits = new Map<string, Commit>();
  /** refs/heads/main here, and on the server. */
  local: string | null = null;
  tracking: string | null = null;
  server: string | null = null;
  /** The logbook on this device. */
  book = logbook();
  /** What isLegacyCheckout() answers. */
  legacy = false;
  installs: { adopt: boolean }[] = [];
  /** Books of the server not cleaned up. */
  serverBooks = 0;
  pushes = 0;
  private next = 1;

  commit(parents: string[], files: Record<string, string>): string {
    const id = `c${this.next++}`;
    this.commits.set(id, { id, parents, files });
    return id;
  }

  /** Another device pushing: the server's branch moves on. */
  serverCommits(content: string | null): string {
    const files: Record<string, string> = content === null ? {} : { [PATH]: content };
    this.server = this.commit(this.server === null ? [] : [this.server], files);
    return this.server;
  }

  ancestors(id: string): Set<string> {
    const seen = new Set<string>();
    const stack = [id];
    while (stack.length > 0) {
      const current = stack.pop() as string;
      if (!seen.has(current)) {
        seen.add(current);
        stack.push(...(this.commits.get(current)?.parents ?? []));
      }
    }
    return seen;
  }

  /** A book here is its text. */
  deps(): SyncDeps<string> {
    return {
      git: {
        heads: async () => ({ local: this.local, remote: this.tracking }),
        fetchBranch: async () => {
          this.tracking = this.server;
          return this.server;
        },
        aheadBehind: async (local, upstream) => {
          const mine = this.ancestors(local);
          const theirs = this.ancestors(upstream);
          return {
            ahead: [...mine].filter((id) => !theirs.has(id)).length,
            behind: [...theirs].filter((id) => !mine.has(id)).length,
          };
        },
        setBranch: async (_branch, commit) => {
          this.local = commit;
        },
        pushBranch: async () => {
          if (this.server !== null && !this.ancestors(this.local as string).has(this.server)) {
            throw new Error('non-fast-forward');
          }
          this.server = this.local;
          this.tracking = this.local;
          this.pushes++;
        },
      },
      logbook: {
        flush: async () => {},
        commit: async ({ parents, pathInRepo, skipIfUnchanged }) => {
          const content = this.book;
          const base = parents[0] ? (this.commits.get(parents[0]) as Commit).files : {};
          if (skipIfUnchanged && parents.length === 1 && base[pathInRepo] === content) {
            return parents[0];
          }
          this.local = this.commit(parents, { ...base, [pathInRepo]: content });
          return this.local;
        },
        isEmpty: async () => lines(this.book).length === 0,
        isLegacyCheckout: async () => this.legacy,
        withServerBook: async (commit, path, work) => {
          this.serverBooks++;
          try {
            return await work((this.commits.get(commit) as Commit).files[path] ?? null);
          } finally {
            this.serverBooks--;
          }
        },
        merge: async (book) => {
          this.book = logbook(...lines(this.book), ...lines(book));
        },
        install: async (book, advance, adopt) => {
          await advance();
          this.book = book;
          this.installs.push({ adopt });
        },
      },
    };
  }

  sync(mode: SyncMode = 'sync') {
    return runSync(mode, config, remote, messages, this.deps());
  }

  pull() {
    return this.sync('pull');
  }

  serverLogbook(): string | undefined {
    return this.server === null ? undefined : this.commits.get(this.server)?.files[PATH];
  }
}

let world: World;

beforeEach(() => {
  world = new World();
});

describe('runSync', () => {
  test('starts the history on an empty server', async () => {
    world.book = logbook('dive 1');
    const result = await world.sync();
    expect(result).toMatchObject({ outcome: 'sent', pushed: true });
    expect(world.serverLogbook()).toBe(logbook('dive 1'));
    expect(world.commits.get(world.server as string)?.parents).toEqual([]);
  });

  test('a first sync merges into what the server has instead of overwriting it', async () => {
    world.serverCommits(logbook('server dive'));
    world.book = logbook('phone dive');
    const result = await world.sync();
    expect(result).toMatchObject({ outcome: 'merged', pushed: true });
    expect(world.serverLogbook()).toBe(logbook('phone dive', 'server dive'));
  });

  test('a first sync on a fresh install just takes the server logbook', async () => {
    const server = world.serverCommits(logbook('server dive'));
    world.book = logbook();
    const result = await world.sync();
    expect(result).toMatchObject({ outcome: 'received', pushed: false });
    expect(world.local).toBe(server);
    expect(world.book).toBe(logbook('server dive'));
  });

  test('a first sync into a repository without a logbook adds it on top', async () => {
    const readme = world.serverCommits(null);
    world.book = logbook('dive 1');
    const result = await world.sync();
    expect(result).toMatchObject({ outcome: 'sent', pushed: true });
    expect(world.commits.get(world.server as string)?.parents).toEqual([readme]);
  });

  test('nothing new anywhere', async () => {
    world.book = logbook('dive 1');
    await world.sync();
    const pushes = world.pushes;
    const result = await world.sync();
    expect(result).toMatchObject({ outcome: 'up-to-date', pushed: false });
    expect(world.pushes).toBe(pushes);
  });

  test('pushes local edits', async () => {
    await world.sync();
    world.book = logbook('dive 1', 'dive 2');
    const result = await world.sync();
    expect(result).toMatchObject({ outcome: 'sent', pushed: true });
    expect(world.serverLogbook()).toBe(logbook('dive 1', 'dive 2'));
  });

  test('takes the server logbook byte for byte when only the server changed', async () => {
    world.book = logbook('dive 1', 'dive 2');
    await world.sync();
    // Another device deleted dive 2: a fast-forward must honour that.
    const server = world.serverCommits(logbook('dive 1'));
    const result = await world.sync();
    expect(result).toMatchObject({ outcome: 'received', pushed: false });
    expect(world.book).toBe(logbook('dive 1'));
    expect(world.local).toBe(server);
    expect(world.installs).toEqual([{ adopt: false }]);
  });

  test('merges when both sides changed, with both parents, then pushes', async () => {
    world.book = logbook('dive 1');
    await world.sync();
    const server = world.serverCommits(logbook('dive 1', 'from laptop'));
    world.book = logbook('dive 1', 'from phone');

    const result = await world.sync();
    expect(result).toMatchObject({ outcome: 'merged', pushed: true });
    expect(world.serverLogbook()).toBe(logbook('dive 1', 'from laptop', 'from phone'));
    const merge = world.commits.get(world.server as string) as Commit;
    expect(merge.parents).toHaveLength(2);
    expect(merge.parents[1]).toBe(server);
    expect(world.serverBooks).toBe(0);
  });

  test('keeps the logbook when the server deleted it', async () => {
    world.book = logbook('dive 1');
    await world.sync();
    world.serverCommits(null);
    const result = await world.sync();
    expect(result).toMatchObject({ outcome: 'sent', pushed: true });
    expect(world.serverLogbook()).toBe(logbook('dive 1'));
  });

  test('a pull commits local edits but does not push them', async () => {
    world.book = logbook('dive 1');
    await world.sync();
    world.serverCommits(logbook('dive 1', 'from laptop'));
    world.book = logbook('dive 1', 'from phone');
    const server = world.server;

    const result = await world.pull();
    expect(result).toMatchObject({ outcome: 'merged', pushed: false, unpushed: true });
    expect(world.server).toBe(server);
    expect(world.book).toBe(logbook('dive 1', 'from laptop', 'from phone'));

    // The next sync sends the merge.
    const next = await world.sync();
    expect(next).toMatchObject({ outcome: 'sent', pushed: true });
    expect(world.serverLogbook()).toBe(logbook('dive 1', 'from laptop', 'from phone'));
  });

  test('a legacy checkout takes the server book before anything is committed', async () => {
    world.book = logbook('dive 1');
    await world.sync();
    const commits = world.commits.size;
    const server = world.serverCommits(logbook('dive 1', 'whole book'));
    world.legacy = true;

    const result = await world.sync();
    expect(result).toMatchObject({ outcome: 'received', pushed: false, head: server });
    expect(world.installs).toEqual([{ adopt: true }]);
    expect(world.commits.size).toBe(commits + 1);
  });

  test('a forced pull replaces the logbook even when both sides changed', async () => {
    world.book = logbook('dive 1', 'duplicate');
    await world.sync();
    const server = world.serverCommits(logbook('dive 1'));
    world.book = logbook('dive 1', 'duplicate', 'from phone');
    const { pushes } = world;

    const result = await world.sync('force-pull');
    expect(result).toEqual({ outcome: 'replaced', pushed: false, unpushed: false, head: server });
    expect(world.book).toBe(logbook('dive 1'));
    expect(world.local).toBe(server);
    expect(world.server).toBe(server);
    expect(world.pushes).toBe(pushes);
    expect(world.serverBooks).toBe(0);

    // Nothing of the old logbook is left to come back with the next sync.
    expect(await world.sync()).toMatchObject({ outcome: 'up-to-date', pushed: false });
    expect(world.serverLogbook()).toBe(logbook('dive 1'));
  });

  test('a forced pull discards edits when the server has nothing new', async () => {
    world.book = logbook('dive 1');
    await world.sync();
    world.book = logbook('dive 1', 'from phone');
    expect(await world.sync('force-pull')).toMatchObject({ outcome: 'replaced' });
    expect(world.book).toBe(logbook('dive 1'));
  });

  test.each(['an empty server', 'a server without the logbook'])(
    'a forced pull from %s changes nothing',
    async (which) => {
      world.book = logbook('dive 1');
      if (which !== 'an empty server') world.serverCommits(null);
      await expect(world.sync('force-pull')).rejects.toThrow();
      expect(world.book).toBe(logbook('dive 1'));
      expect(world.local).toBeNull();
      expect(world.commits.size).toBe(which === 'an empty server' ? 0 : 1);
    },
  );

  test('a push the server refuses fails the sync', async () => {
    world.book = logbook('dive 1');
    await world.sync();
    world.book = logbook('dive 1', 'dive 2');
    const deps = world.deps();
    deps.git.pushBranch = async () => {
      throw new Error('refused');
    };
    await expect(runSync('sync', config, remote, messages, deps)).rejects.toThrow('refused');
  });
});

test('does not replace the working file when the staged log fails or the branch cannot advance', async () => {
  world.serverCommits('remote');
  const deps = world.deps();
  deps.git.setBranch = async () => { throw new Error('branch failed'); };
  await expect(runSync('pull', config, remote, messages, deps)).rejects.toThrow('branch failed');
  expect(world.book).toBe('');
  expect(world.serverBooks).toBe(0);
  deps.logbook.install = async () => { throw new Error('parse failed'); };
  await expect(runSync('pull', config, remote, messages, deps)).rejects.toThrow('parse failed');
  expect(world.local).toBeNull();
  expect(world.serverBooks).toBe(0);
});

// AI-generated (Claude)
// One sync of the logbook with its git repository.
//
// Order matters, and is chosen so that the slow, interruptible part comes
// first and changes nothing:
//
//   1. fetch the server's branch (network; touches only a remote-tracking ref)
//   2. write pending edits and commit the working logbook if it changed
//   3. decide (src/models/git/sync-plan.ts) and bring in the server's logbook
//   4. push, unless this is a pull
//
// Everything that touches the app - flushing, merging, reloading - comes in
// through `SyncDeps`, so this file is plain sequencing that the Node tests can
// drive with a fake repository (src/lib/git/sync.test.ts).

import type { CommitFileArgs, Heads, Remote } from '../../../modules/git-sync/src';
import type { GitSyncConfig } from '../../models/git/sync-config';
import type { SyncMode, SyncOutcome, SyncResult } from '@/models/git/sync-plan';
import { planSync } from '../../models/git/sync-plan';

export type BookCommit = Omit<CommitFileArgs, 'file' | 'additional'>;

/** `Book` is a server's logbook brought onto this device, however the device keeps it. */
export type SyncDeps<Book> = {
  git: {
    heads(branch: string): Promise<Heads>;
    fetchBranch(branch: string, remote: Remote): Promise<string | null>;
    aheadBehind(local: string, upstream: string): Promise<{ ahead: number; behind: number }>;
    setBranch(branch: string, commit: string): Promise<void>;
    pushBranch(branch: string, remote: Remote): Promise<void>;
  };
  logbook: {
    /** Writes pending edits to disk. */
    flush(): Promise<void>;
    /** Commits the logbook as it is on disk, and resolves to the branch's commit. */
    commit(args: BookCommit): Promise<string>;
    /** True when there are no dives, no sites and nothing beside them. */
    isEmpty(): Promise<boolean>;
    /**
     * True when the logbook is, unchanged, what `local` holds: a commit of the dives alone,
     * from before there was anything beside them, where `server` has a whole book by now.
     */
    isLegacyCheckout(local: string, server: string, pathInRepo: string): Promise<boolean>;
    /** Runs `work` with the logbook of a commit, or null if it has none, and cleans up. */
    withServerBook<T>(
      commit: string,
      pathInRepo: string,
      work: (book: Book | null) => Promise<T>,
    ): Promise<T>;
    /** Merges the server's dives into the loaded logbook and writes the result. */
    merge(book: Book): Promise<void>;
    /**
     * Puts the server's logbook in the place of this one, and the branch with it, through
     * `advance`. Refuses another logbook than this one unless `adopt` says to take it.
     */
    install(book: Book, advance: () => Promise<void>, adopt: boolean): Promise<void>;
  };
};

export type CommitMessages = { update: string; merge: string };

export async function runSync<Book>(
  mode: SyncMode,
  config: GitSyncConfig,
  remote: Remote,
  messages: CommitMessages,
  { git, logbook }: SyncDeps<Book>,
): Promise<SyncResult> {
  const { branch, pathInRepo, authorName, authorEmail } = config;

  const { local: before } = await git.heads(branch);
  const server = await git.fetchBranch(branch, remote);
  await logbook.flush();

  const commit = (parents: string[], message: string, skipIfUnchanged = false) =>
    logbook.commit({
      pathInRepo,
      branch,
      parents,
      message,
      authorName,
      authorEmail,
      skipIfUnchanged,
    });
  const relation = async (local: string | null) =>
    local === null || server === null || local === server ? null : git.aheadBehind(local, server);

  // The files beside the dives are new to a legacy checkout: committing them would fork
  // it, and give the same book a second identity.
  const legacy =
    before !== null &&
    server !== null &&
    (await relation(before))?.ahead === 0 &&
    (await logbook.isLegacyCheckout(before, server, pathInRepo));
  const local =
    before === null || legacy ? before : await commit([before], messages.update, true);
  const plan = planSync({
    local,
    server,
    relation: await relation(local),
    empty: local === null && (await logbook.isEmpty()),
    legacy,
  });

  const done = async (
    head: string,
    outcome: SyncOutcome,
    logbookChanged: boolean,
  ): Promise<SyncResult> => {
    const needsPush = server !== head;
    const pushed = mode === 'sync' && needsPush;
    if (pushed) await git.pushBranch(branch, remote);
    return { outcome, logbookChanged, pushed, unpushed: needsPush && !pushed, head };
  };

  switch (plan.kind) {
    case 'up-to-date':
      return done(plan.head, 'up-to-date', false);
    case 'push':
      return done(plan.head, 'sent', false);
    case 'start':
      return done(await commit([], messages.update), 'sent', false);
    case 'take': {
      const taken = await logbook.withServerBook(plan.server, pathInRepo, async (book) => {
        if (book === null) return false;
        await logbook.install(book, () => git.setBranch(branch, plan.server), plan.adopt);
        return true;
      });
      // A server without the logbook, new or removed: ours goes on top of its history
      // rather than the deletion winning.
      return taken
        ? done(plan.server, 'received', true)
        : done(await commit([plan.server], messages.update), 'sent', false);
    }
    case 'merge': {
      const merged = await logbook.withServerBook(plan.server, pathInRepo, async (book) => {
        if (book === null) return false;
        await logbook.merge(book);
        return true;
      });
      const head = await (plan.local === null
        ? commit([plan.server], messages.update)
        : commit([plan.local, plan.server], messages.merge));
      return done(head, merged ? 'merged' : 'sent', merged);
    }
  }
}

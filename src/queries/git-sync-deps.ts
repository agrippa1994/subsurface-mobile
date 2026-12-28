// AI-generated (Claude)
// What a sync (src/lib/git/sync.ts) does to the repository and to the logbook, on the
// device: the native git module, the logbook's files and the cache over them.

import { type QueryClient } from '@tanstack/react-query';
import { uuid } from 'expo';
import { Directory, File, Paths } from 'expo-file-system';
import {
  background,
  clearHistory,
  listDives,
  listDiveSites,
  withLogbookReplacement,
} from '../../modules/ssrf-core/src';
import {
  aheadBehind,
  commitFile,
  extractFile,
  fetchBranch,
  heads,
  pushBranch,
  setBranch,
} from '../../modules/git-sync/src';
import {
  additionalFiles,
  compatible,
  gitManifest,
  onlyDives,
  reader,
  refuseUnmanaged,
  remoteBook,
  sameFile,
  type Extract,
} from '@/lib/git/managed';
import { BOOK, limit, manifest } from '@/models/book-format';
import { discard } from '@/lib/files';
import { bookDirectory, freezeBook, restore, stageFolder } from '@/lib/logbook-file';
import { toNativePath } from '@/lib/native-path';
import { flush, logbookStamp, unchangedSince } from '@/lib/logbook-persist';
import { commitLogbook } from '@/lib/logbook-write';
import { type SyncDeps } from '@/lib/git/sync';
import { ensureLogbookLoaded } from '@/lib/logbook-load';
import { adoptLogbook } from '@/queries/logbook-mutations';
import { t } from '@/i18n';

/** The logbook of a commit on the server, brought into the cache. */
type ServerBook = {
  logbook: File;
  /** All of the book's files, or null for a commit that holds only a logbook. */
  book: Directory | null;
};

/** Nothing in the module and nothing beside the dives: any book may take its place. */
function emptyBook() {
  return listDives().length === 0 && listDiveSites().length === 0 && onlyDives(bookDirectory());
}

export function syncDeps(client: QueryClient): SyncDeps<ServerBook> {
  /** The logbook as it was committed. */
  let committed = logbookStamp();
  const cached = (name: string) => `git-${name}-${uuid.v4()}`;
  const extract: Extract = async (commit, path, destination) => {
    const found = await extractFile(commit, path, toNativePath(destination.uri));
    if (found && destination.size > limit) throw new Error(t('errors.invalidBackup'));
    return found;
  };
  const read = reader(extract, new File(Paths.cache, cached('entry')));
  return {
    git: { heads, fetchBranch, aheadBehind, setBranch, pushBranch },
    logbook: {
      async flush() {
        // The commit must hold every edit made so far, and must not race the
        // initial load (src/queries/logbook-mutations.ts explains that race).
        await ensureLogbookLoaded(client);
        await flush();
        committed = logbookStamp();
      },
      async commit(args) {
        // Native Git runs off-thread. Freeze all files before its first read,
        // so an editor save during the commit belongs to the next sync.
        const dir = freezeBook();
        try {
          const own = new File(dir, BOOK.manifest);
          const bytes = own.bytesSync();
          own.writeSync(gitManifest(bytes, args.pathInRepo));
          const file = toNativePath(new File(dir, BOOK.dives).uri);
          const additional = await additionalFiles(
            read,
            args.parents[0],
            args.pathInRepo,
            file,
            manifest(bytes),
          );
          return (await commitFile({ ...args, file, additional })).commit;
        } finally {
          discard(dir);
        }
      },
      async isEmpty() {
        await ensureLogbookLoaded(client);
        return emptyBook();
      },
      async isLegacyCheckout(local, server, path) {
        const root = path.slice(0, path.lastIndexOf('/') + 1);
        if (
          (await read(local, root + BOOK.manifest)) ||
          !(await read(server, root + BOOK.manifest)) ||
          !onlyDives(bookDirectory())
        )
          return false;
        const prior = new File(Paths.cache, cached('prior'));
        try {
          if (
            !(await extract(local, path, prior)) ||
            !(await sameFile(prior, new File(bookDirectory(), BOOK.dives)))
          )
            return false;
          // Reject partial metadata sets even if the parent lacks a manifest.
          await refuseUnmanaged(read, local, path);
          return true;
        } finally {
          discard(prior);
        }
      },
      async withServerBook(commit, path, work) {
        const logbook = new File(Paths.cache, cached('sync') + '.ssrf');
        const book = new Directory(Paths.cache, cached('incoming'));
        try {
          const found = await extract(commit, path, logbook);
          const whole = await remoteBook(extract, read, commit, path, found ? logbook : null, book);
          return await work(found ? { logbook, book: whole ? book : null } : null);
        } finally {
          discard(logbook);
          discard(book);
        }
      },
      async merge({ logbook, book }) {
        if (book && !(await compatible(bookDirectory(), book, true)))
          throw new Error(t('errors.bookConflict'));
        await commitLogbook(client, () => background.importFile(toNativePath(logbook.uri)), {
          refresh: 'reset',
          // What came in is the server's, and is not the diver's to take back: a state
          // from before it would overwrite it unasked. A sync with nothing to bring in
          // leaves the history alone. Taking the server's logbook whole goes through
          // replaceLogbook, which forgets by itself.
          applied: () => clearHistory(),
        });
        // What is committed next is the file.
        await flush();
      },
      async install({ logbook, book }, advance, adopt) {
        const { path } = await ensureLogbookLoaded(client);
        if (!unchangedSince(committed)) throw new Error(t('errors.logbookChanged'));
        await withLogbookReplacement(t('errors.syncRunning'), async (install) => {
          if (
            book &&
            !adopt &&
            !(await compatible(bookDirectory(), book, false)) &&
            !emptyBook()
          )
            throw new Error(t('errors.bookConflict'));
          let next = book;
          if (!next) {
            // Only its dives are the server's to give: the rest stays as it is here.
            next = freezeBook();
            const dives = new File(next, BOOK.dives);
            dives.delete();
            logbook.copySync(dives);
          }
          await restore(stageFolder(next), {
            install,
            publish: (lastLoad) => adoptLogbook(client, { path, lastLoad }),
            advance,
            keepOld: true,
          });
        });
      },
    },
  };
}

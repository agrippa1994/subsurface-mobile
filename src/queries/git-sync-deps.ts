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
import { limit, manifest } from '@/models/portable';
import { bookDirectory, freezeBook, restore, toNativePath } from '@/lib/logbook-file';
import { flush, logbookStamp, unchangedSince } from '@/lib/logbook-persist';
import { commitLogbook, orThrow } from '@/lib/logbook-write';
import { type SyncDeps } from '@/lib/git/sync';
import { ensureLogbookLoaded } from '@/lib/logbook-load';
import { adoptLogbook } from '@/queries/logbook-mutations';
import { t } from '@/i18n';
import { fromNativePath } from '@/lib/native-path';

function removeSyncFile(path: string) {
  const file = new File(fromNativePath(path));
  if (file.exists) file.delete();
}

/** Nothing in the module and nothing beside the dives: any book may take its place. */
function emptyBook() {
  return listDives().length === 0 && listDiveSites().length === 0 && onlyDives(bookDirectory());
}

export function syncDeps(client: QueryClient): SyncDeps {
  /** The logbook as it was committed. */
  let committed = logbookStamp();
  // The server's book, laid out on disk. Null for a commit that holds only a logbook.
  let incoming: Directory | null = null;
  const cached = (name: string) => `git-${name}-${uuid.v4()}`;
  const extract: Extract = async (commit, path, destination) => {
    const found = await extractFile(commit, path, toNativePath(destination.uri));
    if (found && destination.size > limit) throw new Error(t('ui.invalidBackup'));
    return found;
  };
  const read = reader(extract, new File(Paths.cache, cached('entry')));
  const dropIncoming = () => {
    if (incoming?.exists) incoming.delete();
    incoming = null;
  };
  return {
    git: {
      heads,
      fetchBranch,
      aheadBehind,
      setBranch,
      pushBranch,
      async commitFile(args) {
        // Native Git runs off-thread. Freeze all files before its first read,
        // so an editor save during the commit belongs to the next sync.
        const dir = freezeBook();
        try {
          const own = new File(dir, 'manifest.json');
          const bytes = own.bytesSync();
          own.writeSync(gitManifest(bytes, args.pathInRepo));
          const file = toNativePath(new File(dir, 'logbook.ssrf').uri);
          const additional = await additionalFiles(
            read,
            args.parents[0],
            args.pathInRepo,
            file,
            manifest(bytes),
          );
          return await commitFile({ ...args, file, additional });
        } finally {
          if (dir.exists) dir.delete();
        }
      },
      async extractFile(commit, path, destination) {
        dropIncoming();
        const file = new File(fromNativePath(destination));
        const found = await extract(commit, path, file);
        const book = new Directory(Paths.cache, cached('incoming'));
        try {
          if (await remoteBook(extract, read, commit, path, found ? file : null, book))
            incoming = book;
        } finally {
          if (!incoming && book.exists) book.delete();
        }
        return found;
      },
    },
    logbook: {
      flush: async () => {
        // The commit must hold every edit made so far, and must not race the
        // initial load (src/queries/logbook-mutations.ts explains that race).
        const { path } = await ensureLogbookLoaded(client);
        await flush();
        committed = logbookStamp();
        return path;
      },
      mergeFrom: async (path) => {
        if (incoming && !(await compatible(bookDirectory(), incoming, true)))
          throw new Error(t('ui.bookConflict'));
        const merge = await commitLogbook(client, () => background.importFile(path), {
          save: 'now',
          refresh: 'reset',
          // What came in is the server's, and is not the diver's to take back: a state
          // from before it would overwrite it unasked. A sync with nothing to bring in
          // leaves the history alone. Taking the server's logbook whole goes through
          // replaceLogbook, which forgets by itself.
          applied: () => clearHistory(),
        });
        orThrow(merge);
      },
      canUpgradeLegacy: async (local, remote, path) => {
        const root = path.slice(0, path.lastIndexOf('/') + 1);
        if (
          (await read(local, root + 'manifest.json')) ||
          !(await read(remote, root + 'manifest.json')) ||
          !onlyDives(bookDirectory())
        )
          return false;
        const prior = new File(Paths.cache, cached('prior'));
        try {
          if (
            !(await extract(local, path, prior)) ||
            !(await sameFile(prior, new File(bookDirectory(), 'logbook.ssrf')))
          )
            return false;
          // Reject partial metadata sets even if the parent lacks a manifest.
          await refuseUnmanaged(read, local, path);
          return true;
        } finally {
          if (prior.exists) prior.delete();
        }
      },
      install: async (source, advance, legacyUpgrade) => {
        const { path } = await ensureLogbookLoaded(client);
        if (!unchangedSince(committed)) throw new Error(t('errors.logbookChanged'));
        await withLogbookReplacement(t('errors.syncRunning'), async (install) => {
          if (
            incoming &&
            !legacyUpgrade &&
            !(await compatible(bookDirectory(), incoming, false)) &&
            !emptyBook()
          )
            throw new Error(t('ui.bookConflict'));
          let book = incoming;
          if (!book) {
            // Only its dives are the server's to give: the rest stays as it is here.
            book = freezeBook();
            const dives = new File(book, 'logbook.ssrf');
            dives.delete();
            new File(fromNativePath(source)).copySync(dives);
          }
          await restore(
            book,
            install,
            (lastLoad) => adoptLogbook(client, { path, lastLoad }),
            advance,
          );
        });
      },
      isEmpty: async () => {
        await ensureLogbookLoaded(client);
        return emptyBook();
      },
    },
    tempPath: () => toNativePath(new File(Paths.cache, cached('sync') + '.ssrf').uri),
    removeFile: (path) => {
      dropIncoming();
      removeSyncFile(path);
    },
  };
}

// AI-generated (Claude)
// What a sync (src/lib/git/sync.ts) does to the repository and to the logbook, on the
// device: the native git module, the logbook's files and the cache over them.

import { type QueryClient } from '@tanstack/react-query';
import { File, Paths } from 'expo-file-system';
import {
  clearHistory,
  importFile,
  listDives,
  listDiveSites,
  withLogbookReplacement,
  getHistoryState,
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
import { additionalFiles, compatible, gitManifest, remoteSnapshot } from '@/lib/git/managed';
import { emptyMetadata, limit, type Snapshot } from '@/lib/portable';
import { readSnapshot, restore, stage, toNativePath } from '@/lib/logbook-file';
import { flush, schedulePersist } from '@/lib/logbook-persist';
import { type SyncDeps } from '@/lib/git/sync';
import { ensureLogbookLoaded } from '@/queries/logbook';
import { adoptLogbook, resetData } from '@/queries/logbook-mutations';
import { t } from '@/i18n';
import { fromNativePath } from '@/lib/native-path';

function removeSyncFile(path: string) {
  const file = new File(fromNativePath(path));
  if (file.exists) file.delete();
}

function emptyBook(files: Snapshot) {
  return listDives().length === 0 && listDiveSites().length === 0 && emptyMetadata(files);
}

export function syncDeps(client: QueryClient): SyncDeps {
  let revision = -1;
  let incoming: Snapshot | null = null;
  const read = async (commit: string, path: string) => {
    const temp = new File(Paths.cache, 'git-entry-' + Date.now());
    try {
      if (!(await extractFile(commit, path, toNativePath(temp.uri)))) return null;
      if (temp.size > limit) throw new Error(t('ui.invalidBackup'));
      return temp.bytesSync();
    } finally {
      if (temp.exists) temp.delete();
    }
  };
  return {
    git: {
      heads,
      fetchBranch,
      aheadBehind,
      setBranch,
      pushBranch,
      async commitFile(args) {
        // Native Git runs off-thread. Freeze all bytes before its first read,
        // so an editor save during the commit belongs to the next sync.
        const files = readSnapshot();
        const dir = stage(files);
        try {
          const file = toNativePath(new File(dir, 'logbook.ssrf').uri);
          new File(dir, 'manifest.json').writeSync(
            gitManifest(files['manifest.json'], args.pathInRepo),
          );
          const additional = await additionalFiles(
            read,
            args.parents[0],
            args.pathInRepo,
            file,
            files,
          );
          return await commitFile({ ...args, file, additional });
        } finally {
          if (dir.exists) dir.delete();
        }
      },
      async extractFile(commit, path, destination) {
        const found = await extractFile(commit, path, destination);
        const file = new File(fromNativePath(destination));
        if (found && file.size > limit) throw new Error(t('ui.invalidBackup'));
        incoming = await remoteSnapshot(read, commit, path, found ? file.bytesSync() : null);
        return found;
      },
    },
    logbook: {
      flush: async () => {
        // The commit must hold every edit made so far, and must not race the
        // initial load (src/queries/logbook-mutations.ts explains that race).
        const { path } = await ensureLogbookLoaded(client);
        await flush();
        revision = getHistoryState().revision;
        return path;
      },
      mergeFrom: async (path) => {
        if (incoming && !compatible(readSnapshot(), incoming, true))
          throw new Error(t('ui.bookConflict'));
        importFile(path);
        schedulePersist();
        // What came in is the server's, and is not the diver's to take back: a state
        // from before it would overwrite it unasked. A sync with nothing to bring in
        // leaves the history alone. Taking the server's logbook whole goes through
        // replaceLogbook, which forgets by itself.
        clearHistory();
        await resetData(client);
        await flush();
      },
      canUpgradeLegacy: async (local, remote, path) => {
        const root = path.slice(0, path.lastIndexOf('/') + 1);
        if (
          (await read(local, root + 'manifest.json')) ||
          !(await read(remote, root + 'manifest.json'))
        )
          return false;
        const current = readSnapshot();
        if (!emptyMetadata(current)) return false;
        const prior = await read(local, path);
        const dives = current['logbook.ssrf'];
        if (!prior || prior.length !== dives.length || !prior.every((b, i) => b === dives[i]))
          return false;
        // Reject partial metadata sets even if the parent lacks a manifest.
        return (await remoteSnapshot(read, local, path, prior)) === null;
      },
      install: async (source, advance, legacyUpgrade) => {
        const { path } = await ensureLogbookLoaded(client);
        if (revision !== getHistoryState().revision) throw new Error(t('errors.logbookChanged'));
        await withLogbookReplacement(t('errors.syncRunning'), async (install) => {
          const current = readSnapshot();
          if (
            incoming &&
            !legacyUpgrade &&
            !compatible(current, incoming, false) &&
            !emptyBook(current)
          )
            throw new Error(t('ui.bookConflict'));
          const files = incoming ?? {
            ...current,
            'logbook.ssrf': new File(fromNativePath(source)).bytesSync(),
          };
          await restore(
            files,
            install,
            (lastLoad) => adoptLogbook(client, { path, lastLoad }),
            advance,
          );
        });
      },
      isEmpty: async () => {
        await ensureLogbookLoaded(client);
        return emptyBook(readSnapshot());
      },
    },
    tempPath: () => toNativePath(new File(Paths.cache, `git-sync-${Date.now()}.ssrf`).uri),
    removeFile: removeSyncFile,
  };
}

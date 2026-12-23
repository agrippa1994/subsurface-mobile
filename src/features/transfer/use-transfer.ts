// AI-generated (Claude)
// Import and export as the screens see them: pick a file, merge or open it,
// share the logbook. Everything file-format is the native module's business
// (see modules/ssrf-core/src/index.ts) and everything wording is
// src/models/transfer.ts; what is left here is the OS plumbing.

import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import { useRouter } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useCallback, useState } from 'react';
import { Alert } from 'react-native';

import { alertFailure, confirm } from '@/lib/alerts';
import { receiveFile, type IncomingFile } from '@/lib/incoming-file';
import { toNativePath } from '@/lib/native-path';
import { recordProblem } from '@/lib/diagnostics';
import { operationSucceeded, warned } from '@/lib/haptics';
import { isBackup } from '@/lib/logbook-file';
import {
  IMPORT_DOCUMENT_TYPES,
  describeImport,
  describeOverlaps,
  exportFileName,
  importNeedsExplaining,
  isLogbookName,
} from '@/models/transfer';
import {
  useExportTo,
  useImportFile,
  useReadSharedDive,
  useReplaceLogbook,
} from '@/queries/logbook-mutations';
import { t } from '@/i18n';
import type { Delivery } from './incoming-files';
import { openSharedDive } from './opened-shared-dive';

export type Transfer = {
  /** True while a picked file is being read, so a screen can disable its rows. */
  busy: boolean;
  /** Picks a file and merges it into the logbook. */
  importFile: () => void;
  /** Picks a logbook and opens it in place of the current one, after confirming. */
  openLogbook: () => void;
  /** Writes the logbook to a temp file and hands it to the share sheet. */
  shareLogbook: () => void;
  shareBackup: () => void;
  /**
   * Handles a file the OS gave the app ("Open in...", AirDrop, a tapped
   * attachment): asks what to do with it, then merges or opens it.
   */
  handleIncoming: (uri: string) => Promise<Delivery>;
};

export function useTransfer(): Transfer {
  // Sharing is the one path with no mutation of its own to report progress, so
  // it keeps a flag; the rest read `isPending` off their mutation.
  const [sharing, setSharing] = useState(false);
  const router = useRouter();
  const { mutateAsync: readShared } = useReadSharedDive();
  const importIntoLog = useImportFile();
  const replaceWith = useReplaceLogbook();
  const exportTo = useExportTo();
  const busy = sharing || importIntoLog.isPending || replaceWith.isPending || exportTo.isPending;

  const merge = useCallback(
    async (path: string): Promise<Delivery> => {
      try {
        const result = await importIntoLog.mutateAsync(path);
        operationSucceeded();
        // A plain import is the toast's to report, with its Undo. Anything more
        // needs reading.
        if (importNeedsExplaining(result)) {
          Alert.alert(t('transferScreen.importComplete'), describeImport(result));
        }
        return 'success';
      } catch (error) {
        alertFailure(t('transferScreen.importFailed'), error);
        return 'failed';
      }
    },
    [importIntoLog],
  );

  const replace = useCallback(
    async (path: string): Promise<Delivery> => {
      try {
        const { lastLoad } = await replaceWith.mutateAsync(path);
        operationSucceeded();
        Alert.alert(
          t('transferScreen.opened'),
          t('transferScreen.openedMessage', {
            dives: t('common.diveCount', { count: lastLoad.dives }),
            sites: t('transferScreen.siteCount', { count: lastLoad.sites }),
          }),
        );
        return 'success';
      } catch (error) {
        alertFailure(t('transferScreen.openFailed'), error);
        return 'failed';
      }
    },
    [replaceWith],
  );

  /**
   * Opens a dive another diver shared in the editor, and waits until that is left. Null
   * for any other file. Asked before a file is merged or opened as a logbook: merging
   * would join it to a dive at the same time, and opening replace the logbook with it.
   */
  const editShared = useCallback(
    async (path: string): Promise<Delivery | null> => {
      if (isBackup(path)) return null;
      const shared = await readShared(path);
      if (!shared) return null;
      const { dive, overlaps } = shared;
      if (overlaps.length > 0) {
        const separately = await new Promise<boolean>((resolve) =>
          confirm({
            title: t('transferScreen.overlapTitle'),
            message: t('transferScreen.overlapMessage', { dives: describeOverlaps(overlaps) }),
            action: t('transferScreen.addSeparately'),
            onConfirm: () => resolve(true),
            onCancel: () => resolve(false),
          }),
        );
        if (!separately) return 'cancelled';
      }
      const delivery = openSharedDive(path, dive);
      // With the list under it, which Save and Cancel go back to, from any tab.
      router.push('/dives/shared', { withAnchor: true });
      return delivery;
    },
    [readShared, router],
  );

  const pick = useCallback(async (): Promise<string | null> => {
    const picked = await DocumentPicker.getDocumentAsync({
      type: IMPORT_DOCUMENT_TYPES,
      // The picked file may live in another app's container or in iCloud, where
      // it can go away or be unreadable; a local copy is what gets parsed.
      copyToCacheDirectory: true,
      multiple: false,
    });
    return picked.canceled ? null : toNativePath(picked.assets[0].uri);
  }, []);

  const choose = useCallback(
    (opening: boolean) => {
      void pick()
        .then(async (path) => {
          if (path === null || (await editShared(path)) !== null) {
            return;
          }
          const backup = isBackup(path);
          if (!opening && !backup) return void merge(path);
          // Opening throws the current logbook away, and is the one thing here that
          // does not undo - so it asks first, every time.
          warned();
          Alert.alert(
            t('transferScreen.openTitle'),
            backup ? t('transferScreen.restoreMessage') : t('transferScreen.openMessage'),
            [
              { text: t('common.cancel'), style: 'cancel' },
              ...(backup ? [] : [{ text: t('common.import'), onPress: () => void merge(path) }]),
              {
                text: t('transferScreen.open'),
                style: 'destructive',
                onPress: () => void replace(path),
              },
            ],
          );
        })
        .catch((error) => alertFailure(t('transferScreen.openFailed'), error));
    },
    [editShared, merge, pick, replace],
  );
  const importFile = useCallback(() => choose(false), [choose]);
  const openLogbook = useCallback(() => choose(true), [choose]);

  const share = useCallback(
    (backup: boolean) => {
      void (async () => {
        setSharing(true);
        try {
          // Exported under a dated name rather than "logbook.ssrf": the name is
          // what the receiving app shows, and it is the copy being shared, not
          // the working file.
          const target = new File(
            Paths.cache,
            backup ? exportFileName().replace(/\.ssrf$/, '.zip') : exportFileName(),
          );
          if (target.exists) {
            target.delete();
          }
          await exportTo.mutateAsync(toNativePath(target.uri));
          if (!(await Sharing.isAvailableAsync())) {
            Alert.alert(t('transferScreen.exportSaved'), target.uri);
            return;
          }
          await Sharing.shareAsync(target.uri, {
            UTI: backup ? 'public.zip-archive' : 'org.subsurface.ssrf',
            mimeType: backup ? 'application/zip' : 'application/xml',
            dialogTitle: t('transferScreen.share'),
          });
        } catch (error) {
          alertFailure(t('transferScreen.exportFailed'), error);
        } finally {
          setSharing(false);
        }
      })();
    },
    [exportTo],
  );

  const handleIncoming = useCallback(
    async (incoming: string): Promise<Delivery> => {
      let received: IncomingFile | undefined;
      try {
        received = await receiveFile(incoming);
        const { path } = received;
        const name = path.slice(path.lastIndexOf('/') + 1);
        const shared = await editShared(path);
        if (shared !== null) return shared;
        const backup = isBackup(path);
        if (!isLogbookName(name) && !backup) return await merge(path);
        const choice = await new Promise<'open' | 'merge' | 'cancel'>((resolve) => {
          Alert.alert(
            name,
            backup ? t('transferScreen.restoreMessage') : t('transferScreen.incoming'),
            [
              { text: t('common.cancel'), style: 'cancel', onPress: () => resolve('cancel') },
              {
                text: t('transferScreen.open'),
                style: 'destructive',
                onPress: () => resolve('open'),
              },
              ...(backup ? [] : [{ text: t('common.import'), onPress: () => resolve('merge') }]),
            ],
            { onDismiss: () => resolve('cancel') },
          );
        });
        if (choice === 'cancel') return 'cancelled';
        return await (choice === 'open' ? replace(path) : merge(path));
      } catch (error) {
        alertFailure(t('transferScreen.openFailed'), error);
        return 'failed';
      } finally {
        try {
          received?.discard();
        } catch (error) {
          recordProblem('Incoming file cleanup', error);
        }
      }
    },
    [editShared, merge, replace],
  );

  return {
    busy,
    importFile,
    openLogbook,
    shareLogbook: () => share(false),
    shareBackup: () => share(true),
    handleIncoming,
  };
}

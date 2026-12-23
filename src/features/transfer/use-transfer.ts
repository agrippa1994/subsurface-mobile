// AI-generated (Claude)
// Import and export as the screens see them: pick a file, merge or open it,
// share the logbook. Everything file-format is the native module's business
// (see modules/ssrf-core/src/index.ts) and everything wording is
// src/models/transfer.ts; what is left here is the OS plumbing.

import * as DocumentPicker from 'expo-document-picker';
import { useCallback, useState } from 'react';
import { Alert } from 'react-native';

import { alertFailure } from '@/lib/alerts';
import { receiveFile, type IncomingFile } from '@/lib/incoming-file';
import { toNativePath } from '@/lib/native-path';
import { recordProblem } from '@/lib/diagnostics';
import { operationSucceeded, warned } from '@/lib/haptics';
import { shareFile } from '@/lib/share-file';
import {
  IMPORT_DOCUMENT_TYPES,
  describeImport,
  exportFileName,
  importNeedsExplaining,
} from '@/models/transfer';
import {
  useExportTo,
  useImportFile,
  useReadSharedDive,
  useReplaceLogbook,
} from '@/queries/logbook-mutations';
import { t } from '@/i18n';
import type { Delivery } from './incoming-files';
import { fileName, inspectFile } from './inspect-file';
import { useSharedDiveImport } from './use-shared-dive-import';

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

/** How the file came: picked to import, picked to open, or handed over by the system. */
type Purpose = 'import' | 'open' | 'incoming';

/**
 * Opening throws the current logbook away, and is the one thing here that does not undo,
 * so it asks first, every time.
 */
function askOpenOrMerge(
  path: string,
  purpose: Purpose,
  backup: boolean,
): Promise<'open' | 'merge' | 'cancel'> {
  const incoming = purpose === 'incoming';
  const message = incoming ? t('transferScreen.incoming') : t('transferScreen.openMessage');
  warned();
  return new Promise((resolve) => {
    Alert.alert(
      incoming ? fileName(path) : t('transferScreen.openTitle'),
      backup ? t('transferScreen.restoreMessage') : message,
      [
        { text: t('common.cancel'), style: 'cancel', onPress: () => resolve('cancel') },
        ...(backup ? [] : [{ text: t('common.import'), onPress: () => resolve('merge') }]),
        {
          text: t('transferScreen.open'),
          style: 'destructive',
          onPress: () => resolve('open'),
        },
      ],
      { onDismiss: () => resolve('cancel') },
    );
  });
}

export function useTransfer(): Transfer {
  // Sharing is the one path with no mutation of its own to report progress, so
  // it keeps a flag; the rest read `isPending` off their mutation.
  const [sharing, setSharing] = useState(false);
  const { mutateAsync: readShared } = useReadSharedDive();
  const importShared = useSharedDiveImport();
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
   * Finds out what the file is and does what `purpose` wants with it, once the diver has
   * been asked where that matters. Rejects if the file cannot be read.
   */
  const take = useCallback(
    async (path: string, purpose: Purpose): Promise<Delivery> => {
      const file = await inspectFile(path, readShared);
      if (file.kind === 'shared') return importShared(path, file.shared);
      const asks =
        file.kind === 'backup' ||
        purpose === 'open' ||
        (purpose === 'incoming' && file.kind === 'logbook');
      if (!asks) return merge(path);
      const choice = await askOpenOrMerge(path, purpose, file.kind === 'backup');
      if (choice === 'cancel') return 'cancelled';
      return choice === 'open' ? replace(path) : merge(path);
    },
    [importShared, merge, readShared, replace],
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
    (purpose: Purpose) => {
      void pick()
        .then((path) => (path === null ? undefined : take(path, purpose)))
        .catch((error) => alertFailure(t('transferScreen.openFailed'), error));
    },
    [pick, take],
  );
  const importFile = useCallback(() => choose('import'), [choose]);
  const openLogbook = useCallback(() => choose('open'), [choose]);

  const share = useCallback(
    (backup: boolean) => {
      void (async () => {
        setSharing(true);
        try {
          // Exported under a dated name rather than "logbook.ssrf": the name is
          // what the receiving app shows, and it is the copy being shared, not
          // the working file.
          await shareFile(
            backup ? exportFileName().replace(/\.ssrf$/, '.zip') : exportFileName(),
            (path) => exportTo.mutateAsync(path),
            {
              UTI: backup ? 'public.zip-archive' : 'org.subsurface.ssrf',
              mimeType: backup ? 'application/zip' : 'application/xml',
              dialogTitle: t('transferScreen.share'),
            },
          );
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
        return await take(received.path, 'incoming');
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
    [take],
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

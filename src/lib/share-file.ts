// AI-generated (Claude)
// Hands a file to the share sheet.

import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Alert } from 'react-native';

import { t } from '@/i18n';
import { toNativePath } from '@/lib/native-path';
import { discard } from './files';

type ShareOptions = Sharing.SharingOptions & {
  /** What to do on a device that cannot share. Says where the file is unless given. */
  unavailable?: (uri: string) => void;
};

function sayWhere(uri: string): void {
  Alert.alert(t('transferScreen.exportSaved'), uri);
}

/** Shares a file that is there already. */
export async function shareExisting(
  uri: string,
  { unavailable = sayWhere, ...options }: ShareOptions,
): Promise<void> {
  if (!(await Sharing.isAvailableAsync())) {
    unavailable(uri);
    return;
  }
  await Sharing.shareAsync(uri, options);
}

/** Shares a file `write` makes for the occasion. Its `name` is what the receiving app shows. */
export async function shareFile(
  name: string,
  write: (path: string) => unknown,
  options: ShareOptions,
): Promise<void> {
  const target = new File(Paths.cache, name);
  discard(target);
  await write(toNativePath(target.uri));
  await shareExisting(target.uri, options);
}

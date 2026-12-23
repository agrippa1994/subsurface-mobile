// AI-generated (Claude)
// Hands a file made for the occasion to the share sheet.

import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Alert } from 'react-native';

import { t } from '@/i18n';
import { toNativePath } from '@/lib/native-path';

/** `write` makes the file. Its `name` is what the receiving app shows. */
export async function shareFile(
  name: string,
  write: (path: string) => Promise<unknown>,
  options: Sharing.SharingOptions,
): Promise<void> {
  const target = new File(Paths.cache, name);
  if (target.exists) {
    target.delete();
  }
  await write(toNativePath(target.uri));
  if (!(await Sharing.isAvailableAsync())) {
    Alert.alert(t('transferScreen.exportSaved'), target.uri);
    return;
  }
  await Sharing.shareAsync(target.uri, options);
}

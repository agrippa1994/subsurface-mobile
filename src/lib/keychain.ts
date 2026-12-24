// AI-generated (Claude)
// The device's keychain, the one place the app keeps a secret: the SSI account, the git key
// and the Wallet signing identity. Not beside the logbook, since the Documents folder is
// visible in the Files app, and its files are exported and shared.

import * as SecureStore from 'expo-secure-store';

/**
 * Readable only while the device is unlocked, and never in iCloud or a device backup: a
 * stolen backup should not carry an account or a key with it.
 */
const OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};

export const keychain = {
  /** Null when there is no such item. */
  read: (item: string) => SecureStore.getItemAsync(item, OPTIONS),
  write: (item: string, value: string) => SecureStore.setItemAsync(item, value, OPTIONS),
  remove: (item: string) => SecureStore.deleteItemAsync(item, OPTIONS),
};

// AI-generated (Claude)
// The Wallet signing identity in the keychain.
//
// Imported once from a .p12 (src/lib/wallet/signing.ts reads it), then kept as
// the certificate and its unencrypted private key, so the .p12 password is not
// stored and a pass can be signed without asking for it again. Same keychain
// policy as the SSI credentials (src/lib/ssi/auth.ts): readable only while the
// device is unlocked, never in a backup or iCloud.

import { serialQueue } from '../serial';
import * as SecureStore from 'expo-secure-store';

import { describeIdentity, importPassIdentity, type PassIdentity, type PassIdentityInfo } from './signing';

const KEY_ITEM = 'wallet-pass-key';
const CERT_ITEM = 'wallet-pass-cert';

const KEYCHAIN_OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};

export type StoredPassIdentity = PassIdentity & PassIdentityInfo;

const ACTIVE = 'wallet-pass-active';
const serialized = serialQueue();
type Slot = 'a' | 'b' | null;
const item = (name: string, slot: Slot) => slot ? name + '-' + slot : name;

async function active(): Promise<Slot> {
  const value = await SecureStore.getItemAsync(ACTIVE, KEYCHAIN_OPTIONS);
  if (value !== null && value !== 'a' && value !== 'b') throw new Error('Invalid Wallet slot');
  return value;
}

async function readPair(slot: Slot) {
  const [keyPem, certPem] = await Promise.all([KEY_ITEM, CERT_ITEM].map(
    name => SecureStore.getItemAsync(item(name, slot), KEYCHAIN_OPTIONS),
  ));
  if (!keyPem || !certPem) return null;
  const identity = { keyPem, certPem };
  return { ...identity, ...describeIdentity(identity) };
}

async function removePair(slot: Slot) {
  for (const name of [KEY_ITEM, CERT_ITEM]) {
    await SecureStore.deleteItemAsync(item(name, slot), KEYCHAIN_OPTIONS);
  }
}

async function activate(identity: StoredPassIdentity, previous: Slot) {
  const next = previous === 'a' ? 'b' : 'a';
  await SecureStore.setItemAsync(item(KEY_ITEM, next), identity.keyPem, KEYCHAIN_OPTIONS);
  await SecureStore.setItemAsync(item(CERT_ITEM, next), identity.certPem, KEYCHAIN_OPTIONS);
  const staged = await readPair(next);
  if (staged?.keyPem !== identity.keyPem || staged.certPem !== identity.certPem) {
    throw new Error('Wallet identity verification failed');
  }
  await SecureStore.setItemAsync(ACTIVE, next, KEYCHAIN_OPTIONS);
  // A retired slot is never read again before both entries are replaced.
  await removePair(previous).catch(() => undefined);
  return identity;
}

export function readPassIdentity(): Promise<StoredPassIdentity | null> {
  return serialized(async () => {
    const slot = await active();
    const identity = await readPair(slot);
    if (!identity || slot) return identity;
    return activate(identity, null).catch(() => identity);
  });
}

export function savePassIdentity(p12Base64: string, password: string): Promise<StoredPassIdentity> {
  return serialized(async () => activate(importPassIdentity(p12Base64, password), await active()));
}

export function deletePassIdentity(): Promise<void> {
  return serialized(async () => {
    const slot = await active();
    if (!slot) {
      const legacy = await readPair(null);
      if (legacy) await activate(legacy, null);
    }
    await removePair(null);
    await SecureStore.deleteItemAsync(ACTIVE, KEYCHAIN_OPTIONS);
    await removePair('a');
    await removePair('b');
  });
}

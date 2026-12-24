// AI-generated (Claude)
// The Wallet signing identity in the keychain.
//
// Imported once from a .p12 (src/lib/wallet/signing.ts reads it), then kept as
// the certificate and its unencrypted private key, so the .p12 password is not
// stored and a pass can be signed without asking for it again.

import { keychain } from '../keychain';
import { serialQueue } from '../serial';

import { describeIdentity, importPassIdentity, type PassIdentity, type PassIdentityInfo } from './signing';

const KEY_ITEM = 'wallet-pass-key';
const CERT_ITEM = 'wallet-pass-cert';

export type StoredPassIdentity = PassIdentity & PassIdentityInfo;

const ACTIVE = 'wallet-pass-active';
const serialized = serialQueue();
type Slot = 'a' | 'b' | null;
const item = (name: string, slot: Slot) => slot ? name + '-' + slot : name;

async function active(): Promise<Slot> {
  const value = await keychain.read(ACTIVE);
  if (value !== null && value !== 'a' && value !== 'b') throw new Error('Invalid Wallet slot');
  return value;
}

async function readPair(slot: Slot) {
  const [keyPem, certPem] = await Promise.all([KEY_ITEM, CERT_ITEM].map(
    name => keychain.read(item(name, slot)),
  ));
  if (!keyPem || !certPem) return null;
  const identity = { keyPem, certPem };
  return { ...identity, ...describeIdentity(identity) };
}

async function removePair(slot: Slot) {
  for (const name of [KEY_ITEM, CERT_ITEM]) {
    await keychain.remove(item(name, slot));
  }
}

async function activate(identity: StoredPassIdentity, previous: Slot) {
  const next = previous === 'a' ? 'b' : 'a';
  await keychain.write(item(KEY_ITEM, next), identity.keyPem);
  await keychain.write(item(CERT_ITEM, next), identity.certPem);
  const staged = await readPair(next);
  if (staged?.keyPem !== identity.keyPem || staged.certPem !== identity.certPem) {
    throw new Error('Wallet identity verification failed');
  }
  await keychain.write(ACTIVE, next);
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
    // Remove legacy entries before clearing the pointer so interrupted
    // deletion cannot make an older signing identity active again.
    await removePair(null);
    await keychain.remove(ACTIVE);
    await removePair('a');
    await removePair('b');
  });
}

// AI-generated (Claude)
// Where the git sync keeps its settings and its key.
//
// The settings are a JSON file next to the logbook, like settings.json. The
// private key goes to the keychain (src/lib/keychain.ts).

import { File, Paths } from 'expo-file-system';

import {
  DEFAULT_GIT_SYNC_CONFIG,
  parseGitSyncConfig,
  serializeGitSyncConfig,
  type GitSyncConfig,
} from '@/models/git/sync-config';
import { readText, writeText } from '../files';
import { keychain } from '../keychain';

const CONFIG_FILENAME = 'git-sync.json';
const KEY_ITEM = 'git-ssh-key';

const configFile = () => new File(Paths.document, CONFIG_FILENAME);

export function readConfig(): GitSyncConfig {
  try {
    const stored = readText(configFile());
    return stored === null ? DEFAULT_GIT_SYNC_CONFIG : parseGitSyncConfig(stored);
  } catch {
    return DEFAULT_GIT_SYNC_CONFIG;
  }
}

export function writeConfig(config: GitSyncConfig): void {
  writeText(configFile(), serializeGitSyncConfig(config));
}

export function updateConfig(change: (config: GitSyncConfig) => GitSyncConfig): GitSyncConfig {
  const next = change(readConfig());
  writeConfig(next);
  return next;
}

export type StoredKey = {
  privateKey: string;
  passphrase?: string;
  /** Shown so it can be added to the git host. Null for a PEM key. */
  publicKey: string | null;
  origin: 'generated' | 'imported';
};

export async function readKey(): Promise<StoredKey | null> {
  try {
    const raw = await keychain.read(KEY_ITEM);
    if (raw === null) {
      return null;
    }
    const stored = JSON.parse(raw) as Partial<StoredKey>;
    if (typeof stored.privateKey !== 'string') {
      return null;
    }
    return {
      privateKey: stored.privateKey,
      passphrase: typeof stored.passphrase === 'string' ? stored.passphrase : undefined,
      publicKey: typeof stored.publicKey === 'string' ? stored.publicKey : null,
      origin: stored.origin === 'imported' ? 'imported' : 'generated',
    };
  } catch {
    return null;
  }
}

export async function writeKey(key: StoredKey): Promise<void> {
  await keychain.write(KEY_ITEM, JSON.stringify(key));
}

export async function deleteKey(): Promise<void> {
  await keychain.remove(KEY_ITEM);
}

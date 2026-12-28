// AI-generated (Claude)
// Git sync settings and their (de)serialization.
//
// Kept in a JSON file of its own next to the logbook (src/lib/git/store.ts).
// Nothing here is secret - the private key is in the keychain - but it is also
// not a preference anyone wants exported with the settings.

import { BOOK } from '../book-format';
import { defaultsOf, field, readJson, text, whole, type ValuesOf } from '../settings-schema';
import { hostKeyId, parseRemoteUrl } from './remote-url';
import { t } from '@/i18n';

const FIELDS = {
  /** SSH URL of the repository; empty while sync is not set up. */
  url: text(''),
  branch: text('main'),
  /** Where in the repository the logbook is kept. */
  pathInRepo: text(BOOK.dives),
  authorName: text('Subsurface Mobile'),
  authorEmail: text('subsurface-mobile@localhost'),
  /** Trusted host key fingerprints ("SHA256:..."), by `hostKeyId`. */
  knownHosts: field<Record<string, string>>({}, (raw) =>
    Object.fromEntries(
      Object.entries(typeof raw === 'object' && raw !== null ? raw : {}).filter(
        ([, fingerprint]) => typeof fingerprint === 'string',
      ),
    ),
  ),
  /** When the last sync finished without an error, ms since the epoch. */
  lastSyncAt: whole<number | null>(null),
};

export type GitSyncConfig = ValuesOf<typeof FIELDS>;

export const DEFAULT_GIT_SYNC_CONFIG: GitSyncConfig = defaultsOf(FIELDS);

export function parseGitSyncConfig(json: string): GitSyncConfig {
  return readJson(FIELDS, json);
}

export function serializeGitSyncConfig(config: GitSyncConfig): string {
  return `${JSON.stringify(config, null, 2)}\n`;
}

/** The fingerprint trusted for the URL's server, if any. */
export function trustedHostKey(config: GitSyncConfig): string | undefined {
  const url = parseRemoteUrl(config.url);
  return url === null ? undefined : config.knownHosts[hostKeyId(url)];
}

export type RepositorySettings = Pick<
  GitSyncConfig,
  'url' | 'branch' | 'pathInRepo' | 'authorName' | 'authorEmail'
>;

/**
 * Why the repository settings cannot be saved, by field, or null if they can.
 * Branch names follow the subset of git's rules a person is likely to break.
 */
export function validateRepositorySettings(
  settings: RepositorySettings,
): { field: keyof RepositorySettings; message: string } | null {
  const branch = settings.branch.trim();
  if (branch === '' || /[\s~^:?*[\\]|\.\.|^\/|\/$|\.lock$|^-/.test(branch)) {
    return { field: 'branch', message: t('git.config.branch') };
  }
  const path = settings.pathInRepo.trim();
  if (
    path === '' ||
    path.startsWith('/') ||
    path.endsWith('/') ||
    path.split('/').some((p) => p === '..' || p === '.git')
  ) {
    return { field: 'pathInRepo', message: t('git.config.path') };
  }
  if (settings.authorName.trim() === '') {
    return { field: 'authorName', message: t('git.config.authorName') };
  }
  if (!/^[^\s<>@]+@[^\s<>@]+$/.test(settings.authorEmail.trim())) {
    return { field: 'authorEmail', message: t('git.config.authorEmail') };
  }
  return null;
}

/**
 * Whether changing from `before` to `after` points the sync at different
 * history, which means the local repository has to start over: its commits
 * belong to the old remote.
 */
export function changesHistory(before: RepositorySettings, after: RepositorySettings): boolean {
  return before.url.trim() !== after.url.trim() || before.branch.trim() !== after.branch.trim();
}

// AI-generated (Claude)
// The Settings section of the git sync. It is set up on a screen of its own; Settings
// shows where it stands and offers the one action people use daily.
import { useRouter } from 'expo-router';
import { useCallback, useMemo } from 'react';

import { useGitSyncRunner } from '@/features/git/use-git-sync-runner';
import { t } from '@/i18n';
import { formatInstant } from '@/models/date-format';
import { useGitKey, useGitSyncConfig } from '@/queries/git-sync';

export type GitSection = {
  /** e.g. "git@github.com:you/logbook.git", or "Not set up". */
  repository: string;
  /** e.g. "Today, 14:02", "Never", or what is missing before a sync can run. */
  lastSync: string;
  /** Whether a URL and a key are both there, so "Sync now" can work. */
  ready: boolean;
  busy: boolean;
  sync: () => void;
  open: () => void;
};

export function useGitSection(): GitSection {
  const router = useRouter();
  const gitConfig = useGitSyncConfig();
  const gitKey = useGitKey();
  const gitRunner = useGitSyncRunner();
  const openGit = useCallback(() => router.push('/settings/git'), [router]);
  return useMemo(() => {
    const hasKey = gitKey.data != null;
    const configured = gitConfig.url !== '';
    return {
      repository: configured ? gitConfig.url : t('settingsScreen.notSetUp'),
      lastSync: !configured
        ? t('settingsScreen.notSetUp')
        : !hasKey
          ? t('settingsScreen.noKey')
          : gitConfig.lastSyncAt === null
            ? t('gitScreen.never')
            : formatInstant(gitConfig.lastSyncAt),
      ready: configured && hasKey,
      busy: gitRunner.busy,
      sync: () => gitRunner.run('sync'),
      open: openGit,
    };
  }, [gitConfig, gitKey.data, gitRunner, openGit]);
}

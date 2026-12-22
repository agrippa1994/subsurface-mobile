// AI-generated (Claude)
// The Settings section of SSI: an account on someone else's server, so Settings only
// reports what the app has - the signing in is a screen of its own.
import { useRouter } from 'expo-router';
import { useCallback, useMemo } from 'react';

import { t } from '@/i18n';
import { useSsiAccount, useSsiSiteIndexInfo } from '@/queries/ssi';

export type SsiSection = {
  /** The signed-in email, or null. */
  account: string | null;
  /** e.g. "36,281 sites" or "Not downloaded". */
  siteCatalogue: string;
  /** Pushes the account screen, where signing in actually happens. */
  open: () => void;
};

export function useSsiSection(): SsiSection {
  const ssiAccount = useSsiAccount();
  const ssiSites = useSsiSiteIndexInfo();
  const router = useRouter();
  const openSsi = useCallback(() => router.push('/settings/ssi'), [router]);
  return useMemo(
    () => ({
      account: ssiAccount.data?.email ?? null,
      siteCatalogue:
        (ssiSites.data?.count ?? 0) === 0
          ? t('settingsScreen.notDownloaded')
          : t('settingsScreen.siteCount', {
              count: ssiSites.data?.count ?? 0,
              formatted: (ssiSites.data?.count ?? 0).toLocaleString(),
            }),
      open: openSsi,
    }),
    [ssiAccount.data, ssiSites.data, openSsi],
  );
}

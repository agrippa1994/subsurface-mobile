// AI-generated (Claude)
// Taking over a dive another diver shared: asks if there is a dive at that time already,
// then opens it in the editor, which adds it (src/features/dives/shared-dive-screen.tsx).

import { useRouter } from 'expo-router';
import { useCallback } from 'react';

import { t } from '@/i18n';
import { confirm } from '@/lib/alerts';
import { keepSharedDive } from '@/lib/shared-dive-file';
import type { DiveSummary, SharedDive } from '@/models';
import { describeOverlaps } from '@/models/transfer';
import type { Delivery } from './incoming-files';

function askToAddBeside(overlaps: readonly DiveSummary[]): Promise<boolean> {
  return new Promise((resolve) =>
    confirm({
      title: t('transferScreen.overlapTitle'),
      message: t('transferScreen.overlapMessage', { dives: describeOverlaps(overlaps) }),
      action: t('transferScreen.addSeparately'),
      onConfirm: () => resolve(true),
      onCancel: () => resolve(false),
    }),
  );
}

export function useSharedDiveImport() {
  const router = useRouter();
  return useCallback(
    async (path: string, { overlaps }: SharedDive): Promise<Delivery> => {
      if (overlaps.length > 0 && !(await askToAddBeside(overlaps))) return 'cancelled';
      const file = keepSharedDive(path);
      router.push(
        { pathname: '/dives/shared', params: { file } },
        {
          // The list under it, from another tab.
          withAnchor: true,
          // The system can hand over one file twice. That is one editor; two dives are two.
          dangerouslySingular: (_name, params) => String(params.file),
        },
      );
      return 'editing';
    },
    [router],
  );
}

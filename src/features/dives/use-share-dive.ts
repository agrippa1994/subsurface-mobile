// AI-generated (Claude)
// Sharing one dive with another diver: the module writes it to a file of its own (see
// exportSharedDive in modules/ssrf-core), this hands it to the share sheet. What the
// other side does with it is src/features/transfer/use-transfer.ts.

import { alertFailure } from '@/lib/alerts';
import { shareFile } from '@/lib/share-file';
import type { DiveSummary } from '@/models';
import { sharedDiveFileName } from '@/models/transfer';
import { useExportSharedDive } from '@/queries/logbook-mutations';
import { t } from '@/i18n';

export function useShareDive(dive: Pick<DiveSummary, 'id' | 'when'>) {
  const exportDive = useExportSharedDive();
  const share = async () => {
    try {
      await shareFile(
        sharedDiveFileName(dive),
        (path) => exportDive.mutateAsync({ id: dive.id, path }),
        {
          UTI: 'org.subsurface.ssrf',
          mimeType: 'application/xml',
          dialogTitle: t('diveForm.shareDive'),
        },
      );
    } catch (error) {
      alertFailure(t('transferScreen.exportFailed'), error);
    }
  };
  return { busy: exportDive.isPending, share: () => void share() };
}

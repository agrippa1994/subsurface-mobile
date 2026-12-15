// AI-generated (Claude)
import type { QueryClient } from '@tanstack/react-query';
import { getDive, updateDive } from '../../../modules/ssrf-core/src';
import { t } from '@/i18n';
import { SSI_TAG_KIND } from '@/models/logbook-history';
import { flush, schedulePersist } from '../logbook-persist';
import { queryKeys } from '../query-keys';

/**
 * The tag a synced dive carries. It is the only durable record that a dive went
 * to SSI - the SSRF format has nowhere else the app may write, and it is in the
 * file, so it survives an export and a reinstall.
 */
export const SSI_TAG = 'ssi';

export function isSyncedToSsi(dive: { tags: string[] }): boolean {
  return dive.tags.some((tag) => tag.toLocaleLowerCase() === SSI_TAG);
}

export type SsiUploadResult = { saved: true } | {
  saved: false;
  error: unknown;
  retryLocal: () => Promise<void>;
};

export async function uploadAndTag(
  client: QueryClient,
  id: number,
  upload: (checkLogbook: () => void) => Promise<void>,
): Promise<SsiUploadResult> {
  const loaded = client.getQueryState(queryKeys.log())?.dataUpdateCount;
  const checkLogbook = () => {
    if (loaded === undefined || client.getQueryState(queryKeys.log())?.dataUpdateCount !== loaded)
      throw new Error(t('errors.logbookChanged'));
  };
  await upload(checkLogbook);
  client.removeQueries({ queryKey: queryKeys.ssiLogbook() });
  const retryLocal = async () => {
    checkLogbook();
    const current = getDive(id);
    if (!isSyncedToSsi(current)) {
      updateDive(id, { tags: [...current.tags, SSI_TAG] }, SSI_TAG_KIND);
      schedulePersist();
    }
    try {
      await flush();
    } finally {
      await client.invalidateQueries({ queryKey: queryKeys.logData() });
    }
  };
  try {
    await retryLocal();
    return { saved: true };
  } catch (error) {
    return { saved: false, error, retryLocal };
  }
}

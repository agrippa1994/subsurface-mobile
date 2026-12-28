// AI-generated (Claude)
import type { QueryClient } from '@tanstack/react-query';
import { getDive, updateDive } from '../../../modules/ssrf-core/src';
import { t } from '@/i18n';

import { SSI_TAG } from '@/models/ssi/tag';
import { logbookStamp, sameLogbook } from '../logbook-persist';
import { commitLogbook } from '../logbook-write';
import { queryKeys } from '../query-keys';

export function isSyncedToSsi(dive: { tags: string[] }): boolean {
  return dive.tags.some((tag) => tag.toLocaleLowerCase() === SSI_TAG);
}

/**
 * A dive that is on SSI. Without the tag that says so here, `retry` sets the tag alone: the
 * upload is never repeated, since SSI would then have the dive twice.
 */
export type SsiUpload = { tagged: true } | { tagged: false; error: unknown; retry: () => Promise<void> };

/** Uploads a dive and tags it, on the dive as it is by then. */
export async function uploadAndTag(
  client: QueryClient,
  id: number,
  upload: (checkLogbook: () => void) => Promise<void>,
): Promise<SsiUpload> {
  const stamp = logbookStamp();
  const checkLogbook = () => {
    if (!sameLogbook(stamp)) throw new Error(t('errors.logbookChanged'));
  };
  checkLogbook();
  await upload(checkLogbook);
  // The number is taken now, and the logbook has one dive more. Not waited for: the
  // dive still has to be tagged, and a slow answer from SSI must not hold that up.
  void client.resetQueries({ queryKey: queryKeys.ssiLogbook() });
  void client.invalidateQueries({ queryKey: queryKeys.ssiDownload() });
  const tagDive = async () => {
    await commitLogbook(
      client,
      () => {
        checkLogbook();
        const { tags } = getDive(id);
        return isSyncedToSsi({ tags })
          ? null
          : updateDive(id, { tags: [...tags, SSI_TAG] }, 'ssiSyncTag');
      },
      { changed: (dive) => dive !== null },
    );
  };
  try {
    await tagDive();
    return { tagged: true };
  } catch (error) {
    return { tagged: false, error, retry: tagDive };
  }
}

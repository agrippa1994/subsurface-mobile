// AI-generated (Claude)
import type { QueryClient } from '@tanstack/react-query';
import { getDive, updateDive } from '../../../modules/ssrf-core/src';
import { t } from '@/i18n';
import { SSI_TAG_KIND } from '@/models/logbook-history';
import { SSI_TAG } from '@/models/ssi/tag';
import { logbookStamp, sameLogbook } from '../logbook-persist';
import { commitLogbook, orThrow, savedNow, type Commit } from '../logbook-write';
import { queryKeys } from '../query-keys';

export function isSyncedToSsi(dive: { tags: string[] }): boolean {
  return dive.tags.some((tag) => tag.toLocaleLowerCase() === SSI_TAG);
}

/**
 * Uploads a dive and tags it. An upload that worked is never repeated for a tag that did
 * not: `retry` of the answer sees to the tag alone, on the dive as it is by then.
 */
export async function uploadAndTag(
  client: QueryClient,
  id: number,
  upload: (checkLogbook: () => void) => Promise<void>,
): Promise<Commit<void>> {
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
    checkLogbook();
    const { tags } = getDive(id);
    const commit = isSyncedToSsi({ tags })
      ? await savedNow(undefined)
      : await commitLogbook(
          client,
          () => updateDive(id, { tags: [...tags, SSI_TAG] }, SSI_TAG_KIND),
          { save: 'now' },
        );
    orThrow<unknown>(commit);
    return true;
  };
  try {
    await tagDive();
    return { result: undefined, saved: true };
  } catch (error) {
    return { result: undefined, saved: false, error, retry: tagDive };
  }
}

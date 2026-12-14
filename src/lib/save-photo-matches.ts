// AI-generated (Claude)
import type { QueryClient } from '@tanstack/react-query';

import { getDive, linkDiveMedia, type DivePicture } from '../../modules/ssrf-core/src';
import { flush, schedulePersist } from './logbook-persist';
import { queryKeys } from './query-keys';

type Group = { id: number; add: DivePicture[] };
type Failure = { stage: 'link' | 'verify' | 'write' | 'refresh'; error: unknown };

export async function savePhotoMatches(client: QueryClient, groups: Group[]) {
  const total = groups.reduce((sum, group) => sum + group.add.length, 0);
  const failures: Failure[] = [];
  let linked: number | undefined = total;
  try {
    linkDiveMedia(groups);
  } catch (error) {
    failures.push({ stage: 'link', error });
    // The older bridge writes one dive per call. A failure can occur after
    // some or even all of the requested links have reached the native log.
    try {
      linked = 0;
      for (const { id, add } of groups) {
        const pictures = getDive(id).pictures ?? [];
        const offsets = new Map(pictures.map((p) => [p.filename, p.offsetSec]));
        linked += add.filter((p) => offsets.get(p.filename) === p.offsetSec).length;
      }
    } catch (error) {
      linked = undefined;
      failures.push({ stage: 'verify', error });
    }
  }

  if (linked !== 0) {
    try {
      schedulePersist();
      await flush();
    } catch (error) {
      failures.push({ stage: 'write', error });
    }
    try {
      await client.invalidateQueries({ queryKey: queryKeys.logData() }, { throwOnError: true });
    } catch (error) {
      failures.push({ stage: 'refresh', error });
    }
  }
  return { linked, total, failures };
}

// AI-generated (Claude)
import { useEffect, useState } from 'react';

import { getDive } from '../../../modules/ssrf-core/src';
import type { DiveSummary } from '@/models';
import { readMissingMediaCounts } from '@/models/dive-list';

// Older Photos clients expose pictures only on getDive. A media-only edit
// can leave listDives structurally identical, so also watch the read timestamp.
export function useMediaCounts(dives: DiveSummary[], updatedAt: number) {
  const [result, setResult] = useState<{ source: DiveSummary[]; rows: DiveSummary[] }>();
  useEffect(() => {
    if (!dives.length || dives[0].mediaCount !== undefined) return;
    let cancelled = false;
    void readMissingMediaCounts(dives, getDive, () => cancelled).then((rows) => {
      if (!cancelled) setResult({ source: dives, rows });
    });
    return () => {
      cancelled = true;
    };
  }, [dives, updatedAt]);
  return result?.source === dives ? result.rows : dives;
}

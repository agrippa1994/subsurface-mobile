// AI-generated (Claude)
// Applying a reviewed bulk edit, exactly as it was reviewed or not at all.

import type { QueryClient } from '@tanstack/react-query';

import { updateDives } from '../../modules/ssrf-core/src';
import type { Dive } from '@/models';
import { BulkError, checkInventory, toDiveEdit } from '@/models/bulk-edit';
import type { BulkReview } from '@/models/bulk-review';
import { unchangedSince } from './logbook-persist';
import { commitLogbook } from './logbook-write';

export function commitBulk(
  client: QueryClient,
  review: BulkReview,
  readInventory: () => string,
): Promise<Dive[]> {
  return commitLogbook(client, () => {
    if (!unchangedSince(review.stamp)) throw new BulkError('stale');
    if (review.inventory !== undefined) checkInventory(review.inventory, readInventory());
    return updateDives(review.rows.map(toDiveEdit), { exclusive: true, historyKind: 'bulkEdit' });
  });
}

// AI-generated (Claude)
// Applying a reviewed bulk edit, exactly as it was reviewed or not at all.

import type { QueryClient } from '@tanstack/react-query';

import { updateDives } from '../../modules/ssrf-core/src';
import type { Dive } from '@/models';
import { BulkError, checkInventory, toDiveEdit } from '@/models/bulk-edit';
import type { BulkReview } from '@/models/bulk-review';
import { unchangedSince } from './logbook-persist';
import { commitLogbook, type Commit } from './logbook-write';

export async function commitBulk(
  client: QueryClient,
  review: BulkReview,
  readInventory: () => string,
): Promise<Commit<Dive[]>> {
  if (!unchangedSince(review.stamp)) throw new BulkError('stale');
  if (review.inventory !== undefined) checkInventory(review.inventory, readInventory());
  return commitLogbook(
    client,
    () =>
      updateDives(review.rows.map(toDiveEdit), { exclusive: true, historyKind: 'bulkEdit' }),
    { save: 'now' },
  );
}

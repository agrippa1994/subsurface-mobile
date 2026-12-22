import { bulkEdit } from '../../modules/ssrf-core/src';
import { BulkError, checkInventory } from '@/models/bulk-edit';
import type { BulkReview } from '@/models/bulk-review';
import { logbookRevision, schedulePersist, flush } from './logbook-persist';

export async function commitBulk(review: BulkReview, readInventory: () => string) {
  const current = logbookRevision();
  if (current.session !== review.session || current.revision !== review.revision)
    throw new BulkError('stale');
  if (review.inventory !== undefined) checkInventory(review.inventory, readInventory());
  bulkEdit(review.rows);
  schedulePersist();
  try {
    await flush();
    return 'saved' as const;
  } catch {
    // Already committed. Reapplying an offset would change the log twice.
    return 'unsaved' as const;
  }
}

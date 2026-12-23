// AI-generated (Claude)
// Changing several dives as one operation.
//
// The general patch path, also used by MCP. The module takes the batch whole or not at
// all, as one undo step. The change is then written before the caller hears of success:
// a screen that closes, or an MCP client that is told "done", must not be ahead of the
// file.

import type { QueryClient } from '@tanstack/react-query';

import { listDives, updateDives } from '../../modules/ssrf-core/src';
import type { Dive, DiveEdit } from '@/models';
import { t } from '@/i18n';
import { gearIds, planAssignment } from '@/models/gear';
import type { LogbookStamp } from '@/models/logbook-stamp';
import { sameLogbook } from './logbook-persist';
import { commitLogbook, savedNow, type Commit } from './logbook-write';

export async function commitDiveChanges(
  client: QueryClient,
  changes: readonly DiveEdit[],
): Promise<Commit<Dive[]>> {
  // A retry with nothing left to change still finishes a save that failed.
  return changes.length === 0
    ? savedNow<Dive[]>([])
    : commitLogbook(client, () => updateDives(changes), { save: 'now' });
}

/** What the diver reviewed: which dives, as they were, in which logbook. */
export type GearReview = {
  stamp: LogbookStamp;
  dives: readonly { id: number; when: number; gear: readonly string[] }[];
};

/**
 * Adds equipment to the dives of a review. Refuses when the logbook, or any
 * reviewed dive's time or equipment, changed after the review; anything else
 * about a dive may change without invalidating it.
 */
export async function assignReviewed(
  client: QueryClient,
  review: GearReview,
  ids: readonly string[],
): Promise<Commit<Dive[]>> {
  if (!sameLogbook(review.stamp)) throw new Error(t('gear.reviewStale'));
  const current = new Map(listDives().map((dive) => [dive.id, dive]));
  const dives = review.dives.map((reviewed) => {
    const dive = current.get(reviewed.id);
    const gear = dive ? gearIds(dive.tags) : [];
    if (
      !dive ||
      dive.when !== reviewed.when ||
      gear.length !== reviewed.gear.length ||
      gear.some((id) => !reviewed.gear.includes(id))
    )
      throw new Error(t('gear.reviewStale'));
    return dive;
  });
  return commitDiveChanges(client, planAssignment(dives, ids, 'add'));
}

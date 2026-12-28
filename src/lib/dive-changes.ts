// AI-generated (Claude)
// Adding equipment to several dives as one operation, as the diver reviewed it. The module
// takes the batch whole or not at all, as one undo step.

import type { QueryClient } from '@tanstack/react-query';

import { getDive, listDives, updateDives } from '../../modules/ssrf-core/src';
import type { Dive, DiveSummary } from '@/models';
import { t } from '@/i18n';
import { computerModel } from '@/models/dive-computers';
import { gearIds, planAssignment } from '@/models/gear';
import type { LogbookStamp } from '@/models/logbook-stamp';
import { logbookStamp, sameLogbook } from './logbook-persist';
import { commitLogbook } from './logbook-write';


/** What the diver reviewed: which dives, as they were, in which logbook. */
export type GearReview = {
  stamp: LogbookStamp;
  dives: readonly {
    id: number;
    when: number;
    gear: readonly string[];
    /** The dive computers, with their device ids, to tell the dive by. */
    computers: string;
  }[];
};

export function reviewDives(dives: readonly DiveSummary[]): GearReview {
  return {
    stamp: logbookStamp(),
    dives: dives.map(({ id, when, tags }) => ({
      id,
      when,
      gear: gearIds(tags),
      // Device ids are only in the full dive; read them for the chosen few.
      computers: getDive(id)
        .dcs.map((dc) =>
          [
            computerModel(dc.model),
            dc.deviceId ? t('gear.assign.device', { id: dc.deviceId }) : '',
          ]
            .filter(Boolean)
            .join(' · '),
        )
        .join(', '),
    })),
  };
}

/**
 * Adds equipment to the dives of a review. Refuses when the logbook, or any
 * reviewed dive's time or equipment, changed after the review; anything else
 * about a dive may change without invalidating it.
 */
export function assignReviewed(
  client: QueryClient,
  review: GearReview,
  ids: readonly string[],
): Promise<Dive[]> {
  return commitLogbook(
    client,
    () => {
      const changes = planAssignment(reviewedDives(review), ids, 'add');
      return changes.length === 0 ? [] : updateDives(changes);
    },
    { changed: (dives) => dives.length > 0 },
  );
}

/** The dives of a review as they are now. Throws if they are not what was reviewed. */
function reviewedDives(review: GearReview): DiveSummary[] {
  if (!sameLogbook(review.stamp)) throw new Error(t('gear.reviewStale'));
  const current = new Map(listDives().map((dive) => [dive.id, dive]));
  return review.dives.map((reviewed) => {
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
}

// AI-generated (Claude)
// Changing several dives as one operation.
//
// This general patch path (also used by MCP) runs individual `updateDive` calls,
// each one undo step. If one of them fails, the steps already taken are undone
// again, so the log is either fully changed or not at all. The change is then
// written before the caller hears of success: a screen that closes, or an MCP
// client that is told "done", must not be ahead of the file.

import { getHistoryState, listDives, undo, updateDive } from '../../modules/ssrf-core/src';
import type { Dive, DivePatch } from '@/models';
import { t } from '@/i18n';
import { gearIds, planAssignment } from '@/models/gear';
import { flush, logbookRevision, schedulePersist } from './logbook-persist';

export type DiveChange = { id: number; patch: DivePatch };

/**
 * `rolled-back`: nothing changed. `not-saved`: every change is in the log but
 * the file write failed; `ids` lists them, and the next save retries.
 * `partial`: undoing a failed batch failed too; `ids` may still be changed.
 */
export class DiveWriteError extends Error {
  constructor(
    readonly kind: 'rolled-back' | 'not-saved' | 'partial',
    readonly ids: readonly number[],
    readonly cause: unknown,
  ) {
    super(cause instanceof Error ? cause.message : String(cause));
    this.name = 'DiveWriteError';
  }
}

export async function commitDiveChanges(changes: readonly DiveChange[]): Promise<Dive[]> {
  const results: Dive[] = [];
  let steps = 0;
  try {
    for (const { id, patch } of changes) {
      const before = getHistoryState().revision;
      results.push(updateDive(id, patch));
      schedulePersist();
      if (getHistoryState().revision !== before) steps++;
    }
  } catch (error) {
    try {
      for (; steps > 0; steps--) undo();
    } catch {
      throw new DiveWriteError(
        'partial',
        results.map((dive) => dive.id),
        error,
      );
    }
    throw new DiveWriteError('rolled-back', [], error);
  }
  // A retry with nothing left to change still finishes a save that failed.
  try {
    await flush();
  } catch (error) {
    throw new DiveWriteError(
      'not-saved',
      results.map((dive) => dive.id),
      error,
    );
  }
  return results;
}

/** What the diver reviewed: which dives, as they were, in which logbook. */
export type GearReview = {
  session: number;
  dives: readonly { id: number; when: number; gear: readonly string[] }[];
};

/**
 * Adds equipment to the dives of a review. Refuses when the logbook, or any
 * reviewed dive's time or equipment, changed after the review; anything else
 * about a dive may change without invalidating it.
 */
export async function assignReviewed(
  review: GearReview,
  ids: readonly string[],
): Promise<Dive[]> {
  if (logbookRevision().session !== review.session) throw new Error(t('gear.reviewStale'));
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
  return commitDiveChanges(planAssignment(dives, ids, 'add'));
}

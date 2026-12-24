// AI-generated (Claude)
// Where a merged dive went.
//
// A merge gives the dive a new id, and any screen open on one of the source dives
// is left holding an id the core no longer knows: the detail screen it was started
// from, or one further back in another tab's stack. Those screens ask here, and
// move on to the merged dive when they are next on screen.
//
// Held for the life of the process and never cleared: the core's dive ids only
// ever count up (dive_getUniqID), so an old entry cannot come to mean another dive
// after a load. The worst it can do is lead to a dive that has gone since, which
// the screen reports as for any other stale id.

import { createStore, useStore } from './store';

type Merge = { sources: readonly number[]; merged: number; undone: boolean };

const merges: Merge[] = [];
/** The dive each one that went is now, one merge on. */
const mergedInto = createStore<ReadonlyMap<number, number>>(new Map());

function rebuild(): void {
  const next = new Map<number, number>();
  for (const { sources, merged, undone } of merges) {
    if (undone) {
      // The merged dive is what went, and a screen on it goes back to the first
      // of the dives it was made of.
      next.set(merged, sources[0]);
    } else {
      for (const id of sources) {
        next.set(id, merged);
      }
    }
  }
  mergedInto.set(next);
}

export function recordMerge(sourceIds: readonly number[], mergedId: number): void {
  merges.push({ sources: sourceIds, merged: mergedId, undone: false });
  rebuild();
}

/**
 * After an undo or redo: a merge may have been taken back, or put back again, and
 * ids survive both (cpp/bindings/history.cpp). Which way a merge leads depends on
 * which side of it the log now holds.
 */
export function reconcileMerges(liveIds: ReadonlySet<number>): void {
  if (merges.length === 0) {
    return;
  }
  for (const merge of merges) {
    merge.undone = !liveIds.has(merge.merged) && merge.sources.some((id) => liveIds.has(id));
  }
  rebuild();
}

/** Follows merges of merges. */
function follow(id: number, links: ReadonlyMap<number, number>): number {
  let current = id;
  const seen = new Set([id]);
  for (let next = links.get(current); next !== undefined; next = links.get(current)) {
    if (seen.has(next)) {
      break;
    }
    seen.add(next);
    current = next;
  }
  return current;
}

/** The id this dive goes by now. */
export function currentDiveId(id: number): number {
  return follow(id, mergedInto.get());
}

/** The same for a screen, which renders again when that changes. */
export function useCurrentDiveId(id: number): number {
  return follow(id, useStore(mergedInto));
}

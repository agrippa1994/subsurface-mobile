// AI-generated (Claude)
// Port of core/tag.cpp. A dive's tags are their names, sorted and without duplicates. The
// C++ core shares one object per tag through a global list, which strings do not need.

import type { TagList } from './model';
import { compareStrings, lowerBound } from './numeric';

/** Adds to `list`, in its place, unless it is there. */
export function taglistAddTag(list: TagList, tag: string): void {
  const index = lowerBound(list, (other) => compareStrings(other, tag));
  if (list[index] !== tag) list.splice(index, 0, tag);
}

/** Removes empty tags and duplicates, and sorts. */
export function taglistCleanup(list: TagList): void {
  const clean = [...new Set(list)].filter((tag) => tag !== '').sort(compareStrings);
  list.splice(0, list.length, ...clean);
}

export const taglistGetTagstring = (list: TagList): string =>
  list.filter((tag) => tag !== '').join(', ');

export function taglistMerge(a: TagList, b: TagList): TagList {
  const merged: TagList = [];
  for (const tag of a) taglistAddTag(merged, tag);
  for (const tag of b) taglistAddTag(merged, tag);
  return merged;
}

// AI-generated (Claude)
import type { ExistingDive } from './ssrf-import';

// --- Recognizing a dive ----------------------------------------------------

/** dive.cpp `similar`: within `expected`, or within 10% of the larger value. */
function similar(a: number, b: number, expected: number): boolean {
  if (a === 0 && b === 0) {
    return true;
  }
  if (a === 0 || b === 0) {
    return false;
  }
  const diff = Math.abs(a - b);
  return diff < expected || diff * 10 < Math.max(a, b);
}

/**
 * The core's `dive::likely_same`, so a dive skipped here is the dive the core would
 * have merged. Skipped rather than merged because a merge files SSI's 5-second copy
 * as a second dive computer on a dive that already has the original download.
 */
export function isSameDive(a: ExistingDive, b: ExistingDive): boolean {
  if (
    !similar(a.maxDepthMm, b.maxDepthMm, 1000) ||
    (a.meanDepthMm > 0 && b.meanDepthMm > 0 && !similar(a.meanDepthMm, b.meanDepthMm, 1000)) ||
    a.durationSec === 0 ||
    b.durationSec === 0 ||
    !similar(a.durationSec, b.durationSec, 5 * 60)
  ) {
    return false;
  }
  const fuzz = Math.max(Math.floor(Math.max(a.durationSec, b.durationSec) / 2), 60);
  return Math.abs(a.when - b.when) <= fuzz;
}

// A matching duration is within 300 seconds or 10% of the longer dive.
// This bounds the time search even when the previous dive was longer.
export class DiveIndex {
  private buckets = new Map<number, Set<number>>();
  private entries: ExistingDive[] = [];

  constructor(dives: readonly ExistingDive[] = []) {
    for (const dive of dives) this.put(dive);
  }

  put(dive: ExistingDive, index = this.entries.length) {
    const previous = this.entries[index];
    if (previous) this.buckets.get(Math.floor(previous.when / 3600))?.delete(index);
    this.entries[index] = dive;
    const hour = Math.floor(dive.when / 3600);
    const bucket = this.buckets.get(hour) ?? new Set<number>();
    bucket.add(index);
    this.buckets.set(hour, bucket);
  }

  find(dive: ExistingDive): number {
    const radius = Math.max(dive.durationSec + 300, dive.durationSec / 0.9) / 2;
    const start = Math.floor((dive.when - radius) / 3600);
    const end = Math.floor((dive.when + radius) / 3600);
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || end - start > 48)
      return this.entries.findIndex(other => isSameDive(dive, other));
    let first = -1;
    for (let hour = start; hour <= end; hour++) {
      for (const i of this.buckets.get(hour) ?? []) {
        if ((first < 0 || i < first) && isSameDive(dive, this.entries[i])) first = i;
      }
    }
    return first;
  }
}

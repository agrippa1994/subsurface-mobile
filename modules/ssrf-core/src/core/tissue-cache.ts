// AI-generated (Claude)
// The tissues after each dive of the log, kept between calls. C++ has nothing like it.
//
// A profile starts with what the dives before it left in the tissues, second by second, back
// to the last 48 hours without a dive. For somebody who dives every day for months this is a
// hundred times the work of the dive itself, and the same work for each dive that is opened.
//
// Only calls that leave the log alone use it (historyRun in api/history.ts says so), and any
// other call empties it. So it cannot hold what an edit has made wrong.

import type { DecoState } from './deco';
import type { Dive } from './model';
import { DecoMode, prefDecoMode, prefs } from './prefs';

/** `tissues` is after the first `count` of `dives`. */
type Entry = { dives: readonly Dive[]; count: number; settings: string; tissues: DecoState };

/** By the last dive of an entry, and `inPlanner`, which breathes other water vapour. */
const entries = { profile: new Map<Dive, Entry>(), planner: new Map<Dive, Entry>() };
let active = false;

const entriesFor = (inPlanner: boolean) => (inPlanner ? entries.planner : entries.profile);

/** What the loading depends on besides the dives: pscrO2() in gas.ts. */
const settings = (): string => `${prefs.o2consumption} ${prefs.bottomsac} ${prefs.pscrRatio}`;

/** VPM-B carries more from dive to dive, by settings of its own. */
const applies = (inPlanner: boolean): boolean =>
  active && prefDecoMode(inPlanner) !== DecoMode.VPMB;

export function forgetTissues(): void {
  entries.profile.clear();
  entries.planner.clear();
}

/** Says whether the log stays as it is until the next call of this. Returns what was said. */
export function allowTissueCache(on: boolean): boolean {
  const before = active;
  active = on;
  return before;
}

/** Puts `ds` as far through `dives` as is known, and returns how many of them that is. */
export function restoreTissues(ds: DecoState, dives: readonly Dive[], inPlanner: boolean): number {
  if (!applies(inPlanner)) return 0;
  const known = entriesFor(inPlanner);
  const now = settings();
  for (let count = dives.length; count > 0; count -= 1) {
    const entry = known.get(dives[count - 1]);
    if (!entry || entry.count !== count || entry.settings !== now) continue;
    let same = count - 1;
    while (same > 0 && entry.dives[same - 1] === dives[same - 1]) same -= 1;
    if (same > 0) continue;
    entry.tissues.copyInto(ds);
    return count;
  }
  return 0;
}

/** Keeps `ds`, which is through the first `count` of `dives`. */
export function keepTissues(
  ds: DecoState,
  dives: readonly Dive[],
  count: number,
  inPlanner: boolean,
): void {
  if (!applies(inPlanner)) return;
  const entry = { dives, count, settings: settings(), tissues: ds.clone() };
  entriesFor(inPlanner).set(dives[count - 1], entry);
}

// AI-generated (Claude)
// Presentation model of the dive editor.
//
// Pure functions only - no React, no native module. The module owns the dive
// (see modules/ssrf-core/cpp/API.md); this file turns a dive into an editable
// draft, turns the draft back into the smallest `DivePatch` that expresses the
// user's changes, and builds the autocomplete suggestions.
//
// Sending a minimal patch matters: `updateDive` overwrites every field the
// patch mentions, so echoing untouched fields back would resurrect stale values
// if the log were reloaded underneath the editor.

import type { Dive, DivePatch, DiveSummary } from './index';
import { isGearTag, splitTags, withGear } from './gear';

/**
 * The editor's own state. Everything is a string or a number the UI can bind
 * to directly; `buddy` and `diveguide` stay comma-separated exactly as the core
 * stores them (`dive::buddy`, `dive::diveguide` in core/dive.h are plain
 * comma-separated `std::string`s).
 */
export type DiveDraft = {
  notes: string;
  buddy: string;
  diveguide: string;
  suit: string;
  rating: number;
  visibility: number;
  /** Equipment ids worn; undefined leaves the dive's references alone. */
  gear?: string[];
  /** Ordinary tags only. Equipment references live in `gear`. */
  tags: string[];
  /** 0 means "no site". */
  siteUuid: number;
};

/** The fields of a dive nobody has filled in. */
export const BLANK_DIVE_DRAFT: DiveDraft = {
  notes: '',
  buddy: '',
  diveguide: '',
  suit: '',
  rating: 0,
  visibility: 0,
  tags: [],
  siteUuid: 0,
};

export function diveDraftFrom(dive: Dive): DiveDraft {
  const { ordinary, gear } = splitTags(dive.tags);
  return {
    notes: dive.notes,
    buddy: dive.buddy,
    diveguide: dive.diveguide,
    suit: dive.suit,
    rating: dive.rating,
    visibility: dive.visibility,
    gear,
    tags: ordinary,
    siteUuid: dive.siteUuid,
  };
}

// --- Lists of names and tags -----------------------------------------------

/**
 * Trims, drops empties and keeps the first of names that differ in case only, in order. The
 * core's `taglist_add_tag` does the same for tags.
 */
export function distinctNames(names: Iterable<string>): string[] {
  const byKey = new Map<string, string>();
  for (const raw of names) {
    const name = raw.trim();
    const key = name.toLocaleLowerCase();
    if (name !== '' && !byKey.has(key)) {
      byKey.set(key, name);
    }
  }
  return [...byKey.values()];
}

/** The names, or the tags, in a comma-separated field. */
export function parseNameList(value: string): string[] {
  return distinctNames(value.split(','));
}

/** The inverse of `parseNameList`, in the core's own spelling: ", " joined. */
export function formatNameList(names: readonly string[]): string {
  return parseNameList(names.join(',')).join(', ');
}

// --- Suggestions -----------------------------------------------------------
//
// The core has no table of buddies, tags or suits: `dive::suit` and the like are free text.
// So what a diver may want to enter again is known only from the dives themselves.

/** What `pick` finds in the loaded log, each name once, sorted. */
function harvest(
  dives: readonly DiveSummary[],
  pick: (dive: DiveSummary) => readonly string[],
): string[] {
  return distinctNames(dives.flatMap(pick)).sort((a, b) => a.localeCompare(b));
}

/** Every buddy and dive guide. */
export function harvestNames(dives: readonly DiveSummary[]): string[] {
  return harvest(dives, (dive) => parseNameList(`${dive.buddy},${dive.diveguide}`));
}

/** Every ordinary tag. */
export function harvestTags(dives: readonly DiveSummary[]): string[] {
  return harvest(dives, (dive) => splitTags(dive.tags).ordinary);
}

/** Every suit worn. */
export function harvestSuits(dives: readonly DiveSummary[]): string[] {
  return harvest(dives, (dive) => [dive.suit]);
}

/** Every cylinder description. */
export function harvestCylinderDescriptions(dives: readonly DiveSummary[]): string[] {
  return harvest(dives, (dive) => dive.cylinderDescriptions);
}

/**
 * The weight types the core ships with (`ws_info_table` in core/equipment.cpp),
 * so the very first weight a diver enters still has something to complete
 * against - unlike suits and cylinders, this corpus has a sensible default set.
 */
const COMMON_WEIGHT_TYPES = ['integrated', 'belt', 'ankle', 'backplate', 'clip-on'];

/**
 * Every weight description, plus the common types. The log's own entries win, so a diver
 * who writes "Belt" keeps their capitalisation rather than being offered "belt" beside it.
 */
export function harvestWeightDescriptions(dives: readonly DiveSummary[]): string[] {
  return distinctNames([
    ...harvest(dives, (dive) => dive.weightDescriptions),
    ...COMMON_WEIGHT_TYPES,
  ]).sort((a, b) => a.localeCompare(b));
}

/**
 * The entries of `corpus` that hold what is typed, without the ones in `taken`. Matching is
 * a case-insensitive substring, as a diver types the surname of "Anna Meier" as often as the
 * first name; those that start with it come first, so "an" offers "Anna" before "Susan".
 * Nothing typed suggests nothing: a dropdown covering the keyboard before a single character
 * is typed is noise.
 */
function matching(
  corpus: readonly string[],
  typed: string,
  taken: readonly string[],
  limit: number,
): string[] {
  const needle = typed.trim().toLocaleLowerCase();
  if (needle === '') {
    return [];
  }
  const left = new Set(taken.map((name) => name.toLocaleLowerCase()));
  const later = (name: string) => (name.toLocaleLowerCase().startsWith(needle) ? 0 : 1);
  return corpus
    .filter((name) => {
      const key = name.toLocaleLowerCase();
      return key.includes(needle) && !left.has(key);
    })
    .sort((a, b) => later(a) - later(b) || a.localeCompare(b))
    .slice(0, limit);
}

/** Suggestions for the name being typed at the end of a comma-separated field. */
export function suggestNames(value: string, corpus: readonly string[], limit = 5): string[] {
  const typed = value.slice(value.lastIndexOf(',') + 1);
  return matching(corpus, typed, parseNameList(value), limit);
}

/** Suggestions for a field that holds one value - the suit, a cylinder description. */
export function suggestValues(value: string, corpus: readonly string[], limit = 5): string[] {
  return matching(corpus, value, [value.trim()], limit);
}

/** Replaces the token being typed with `name`, leaving the earlier ones alone. */
export function applySuggestion(value: string, name: string): string {
  const head = parseNameList(value.slice(0, value.lastIndexOf(',') + 1));
  return formatNameList([...head, name]) + ', ';
}

// --- Patch building --------------------------------------------------------

function sameTags(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((tag, index) => tag === b[index]);
}

/** What a dive has on record: its tags with the equipment references among them. */
export type RecordedDive = Omit<DiveDraft, 'gear'>;

/**
 * The smallest patch that turns `dive` into `draft`. Returns an empty object
 * when nothing changed, which the caller uses to skip the write (and with it
 * the re-serialization of the whole logbook).
 *
 * Name lists and tags are normalized before comparison, so re-spacing
 * "Alice,Bob" to "Alice, Bob" is not a change.
 */
export function buildDivePatch(dive: RecordedDive, draft: DiveDraft): DivePatch {
  const patch: DivePatch = {};

  if (draft.notes !== dive.notes) {
    patch.notes = draft.notes;
  }
  const buddy = formatNameList(parseNameList(draft.buddy));
  if (buddy !== formatNameList(parseNameList(dive.buddy))) {
    patch.buddy = buddy;
  }
  const diveguide = formatNameList(parseNameList(draft.diveguide));
  if (diveguide !== formatNameList(parseNameList(dive.diveguide))) {
    patch.diveguide = diveguide;
  }
  if (draft.suit.trim() !== dive.suit.trim()) {
    patch.suit = draft.suit.trim();
  }
  if (clampRating(draft.rating) !== dive.rating) {
    patch.rating = clampRating(draft.rating);
  }
  if (clampRating(draft.visibility) !== dive.visibility) {
    patch.visibility = clampRating(draft.visibility);
  }

  // References to equipment stay as the dive has them, but for those the draft changes.
  const worn = dive.tags.filter(isGearTag);
  // Typed by hand, one of those would not be an ordinary tag.
  const typed = splitTags(draft.tags).ordinary;
  const edited = distinctNames([...typed, ...worn]);
  const tags = draft.gear ? (withGear(edited, draft.gear) ?? edited) : edited;
  if (!sameTags(tags, distinctNames([...splitTags(dive.tags).ordinary, ...worn]))) {
    patch.tags = tags;
  }
  if (draft.siteUuid !== dive.siteUuid) {
    patch.siteUuid = draft.siteUuid;
  }

  return patch;
}

export function isEmptyPatch(patch: DivePatch): boolean {
  return Object.keys(patch).length === 0;
}

/** Ratings and visibility are 0-5 in the core (`dive::rating`). */
export function clampRating(value: number): number {
  return Math.max(0, Math.min(5, Math.round(value)));
}

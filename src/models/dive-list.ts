// AI-generated (Claude)
// Presentation model of the dive list.
//
// Pure functions only - no React, no native module. The native module owns the
// dives (see modules/ssrf-core/cpp/API.md); this file only decides how the rows
// it hands over are ordered, grouped and rendered, which is what the vitest
// suite can check without a device.

import type { Dive, DiveSummary } from './index';
import {
  formatDiveDate,
  formatDiveDateNumeric,
  formatDiveMonthLong,
  formatDiveTime,
} from './date-format';
import { formatDepth, formatDuration, type Units } from './units';
import { t } from '@/i18n';

/** Section label used for dives that belong to no trip. */
export function noTripLabel(): string {
  return t('diveList.noTrip');
}

/** Title of a trip nobody has named: a dive without a site starts one. */
export function untitledTripLabel(): string {
  return t('diveList.untitledTrip');
}

/** A trip's location as a title. */
export function tripTitle(location: string): string {
  const trimmed = location.trim();
  return trimmed === '' ? untitledTripLabel() : trimmed;
}

export type DiveTripSection = {
  /** Stable within one loaded log. */
  key: string;
  /** The trip this section shows, 0 for a run of dives outside any trip. */
  tripId: number;
  title: string;
  /** Unix seconds of the newest and oldest dive in the section. */
  newestWhen: number;
  oldestWhen: number;
  dives: DiveSummary[];
};

/** Newest dive first, ties broken by dive number so the order is total. */
export function sortDivesNewestFirst(dives: readonly DiveSummary[]): DiveSummary[] {
  return [...dives].sort((a, b) => b.when - a.when || b.number - a.number || b.id - a.id);
}

/**
 * Groups dives into trip sections.
 *
 * A trip gets one section however its dives fall in time: its place is that of
 * its newest dive, and every dive of the trip is in it - the same tree desktop
 * Subsurface shows. Two trips with one location stay two sections, and a trip
 * with no location is still a trip. A dive added from the trip picker can lie
 * outside the trip's former date range, so a trip need not be contiguous.
 *
 * Dives without a trip fall into runs of their own, ended by the next trip that
 * starts; a dive of a trip already listed does not end a run.
 *
 * Input order does not matter; the result is newest-first, and so is every
 * section.
 */
export function groupDivesByTrip(dives: readonly DiveSummary[]): DiveTripSection[] {
  const sorted = sortDivesNewestFirst(dives);
  const sections: DiveTripSection[] = [];
  const trips = new Map<number, DiveTripSection>();
  let run: DiveTripSection | null = null;

  for (const dive of sorted) {
    const existing = dive.tripId !== 0 ? trips.get(dive.tripId) : run;
    if (existing) {
      existing.dives.push(dive);
      existing.oldestWhen = dive.when;
      continue;
    }

    const section: DiveTripSection = {
      key: dive.tripId !== 0 ? `trip-${dive.tripId}` : `dive-${dive.id}`,
      tripId: dive.tripId,
      title: dive.tripId !== 0 ? tripTitle(dive.tripLocation) : noTripLabel(),
      newestWhen: dive.when,
      oldestWhen: dive.when,
      dives: [dive],
    };
    sections.push(section);
    if (dive.tripId !== 0) {
      trips.set(dive.tripId, section);
      run = null;
    } else {
      run = section;
    }
  }

  return sections;
}

/** Yield between small batches of synchronous JSI reads on older native builds. */
export async function readMissingMediaCounts(
  dives: DiveSummary[],
  read: (id: number) => Pick<Dive, 'pictures'>,
  cancelled: () => boolean,
): Promise<DiveSummary[]> {
  const rows = dives.slice();
  let start = Date.now();
  for (let i = 0; i < dives.length; i++) {
    const dive = dives[i];
    if (dive.mediaCount !== undefined) continue;
    if (Date.now() - start >= 5) {
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      start = Date.now();
    }
    if (cancelled()) return dives;
    try {
      const count = read(dive.id).pictures?.length ?? 0;
      if (count) rows[i] = { ...dive, mediaCount: count };
    } catch {
      // A merge or deletion may remove this ID before the list refreshes.
      continue;
    }
  }
  return rows;
}

// --- Row rendering ---------------------------------------------------------

export type DiveRow = {
  id: number;
  /** Site name, falling back to the trip location and then to a placeholder. */
  title: string;
  /** Local date of the dive, e.g. "12 Mar 2024". */
  dateText: string;
  /** Local time of the dive, e.g. "09:14". */
  timeText: string;
  /** The line under the title: date and time, e.g. "12 Mar 2024, 09:14". */
  subtitle: string;
  /** "#12" or an empty string when the dive is unnumbered. */
  numberText: string;
  /**
   * The dive number for the list's leading badge, e.g. "12". The badge is
   * always drawn so the rows line up; an unnumbered dive shows "-".
   */
  badgeText: string;
  mediaCount: number;
  /** e.g. "20.1 m", or an empty string when the depth is unknown. */
  depthText: string;
  /** e.g. "42:15", or an empty string when the duration is unknown. */
  durationText: string;
  /** 0-5, as stored; the UI draws the stars. */
  rating: number;
  invalid: boolean;
  /** Made by the planner, not dived. */
  planned: boolean;
  /**
   * What VoiceOver reads for the row. The visual row is glanceable shorthand -
   * "#12", a run of stars, "20.1 m - 42:15" - which a screen reader would
   * either spell out or skip, so the same facts are written out here as a
   * sentence and set as the row's accessibility label.
   */
  accessibilityLabel: string;
};

/**
 * `dive::when` is not a UTC instant: the core stores the wall-clock time the
 * dive was logged at as if it were UTC (`utc_mktime()` on the local fields -
 * parse-xml for SSRF `time='...'`, libdivecomputer and the Suunto JSON importer
 * alike), and desktop Subsurface reads it back with the UTC calendar. Formatting
 * it in the phone's zone would shift every dive by the phone's offset, so it is
 * formatted in UTC: a dive at 15:25 in Egypt reads 15:25 wherever the phone is.
 */
export function formatDate(when: number): string {
  return formatDiveDate(when);
}

export function diveRowTitle(dive: DiveSummary): string {
  const site = dive.siteName.trim();
  if (site !== '') {
    return site;
  }
  const trip = dive.tripLocation.trim();
  return trip !== '' ? trip : t('diveList.unnamedDive');
}

export function toDiveRow(
  dive: DiveSummary,
  units: Units): DiveRow {
  const depthText = dive.maxDepthMm > 0 ? formatDepth(dive.maxDepthMm, units) : '';
  const durationText = dive.durationSec > 0 ? formatDuration(dive.durationSec) : '';

  const title = diveRowTitle(dive);
  const dateText = formatDiveDate(dive.when);
  const timeText = formatDiveTime(dive.when);

  const spoken: string[] = [title, t('diveList.spoken.dateAt', { date: dateText, time: timeText })];
  if (dive.number > 0) {
    spoken.push(t('diveList.spoken.number', { number: dive.number }));
  }
  if (depthText !== '') {
    spoken.push(t('diveList.spoken.maxDepth', { depth: depthText }));
  }
  if (dive.durationSec > 0) {
    spoken.push(t('diveList.spoken.duration', { duration: spokenDuration(dive.durationSec) }));
  }
  if (dive.rating > 0) {
    spoken.push(t('diveList.spoken.rated', { rating: Math.round(dive.rating) }));
  }
  const mediaCount = dive.mediaCount ?? 0;
  if (mediaCount > 0) {
    spoken.push(t('diveList.spoken.media', { count: mediaCount }));
  }
  if (dive.invalid) {
    spoken.push(t('diveList.spoken.invalid'));
  }
  if (dive.planned) {
    spoken.push(t('diveList.spoken.planned'));
  }

  return {
    id: dive.id,
    title,
    dateText,
    timeText,
    subtitle: `${dateText}, ${timeText}`,
    numberText: dive.number > 0 ? `#${dive.number}` : '',
    badgeText: dive.number > 0 ? String(dive.number) : '-',
    depthText,
    durationText,
    mediaCount,
    rating: dive.rating,
    invalid: dive.invalid,
    planned: dive.planned,
    accessibilityLabel: spoken.join(', '),
  };
}

/**
 * A row of a list that is already about one site, where the site name would
 * repeat on every row: the date leads instead, over the trip it belonged to.
 */
export function toSiteDiveRow(
  dive: DiveSummary,
  units: Units): DiveRow {
  const row = toDiveRow(dive, units);
  return { ...row, title: row.subtitle, subtitle: dive.tripLocation.trim() };
}

/** "42 minutes" rather than "42:15", which VoiceOver reads as a time of day. */
function spokenDuration(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  const minuteText = t('common.minutes', { count: rest });
  if (hours === 0) {
    return minuteText;
  }
  const hourText = t('common.hours', { count: hours });
  return rest === 0 ? hourText : `${hourText} ${minuteText}`;
}

/** "3 dives - 12 Mar 2024" or, for a range, "... - 12-15 Mar 2024". */
export function sectionSubtitle(section: DiveTripSection): string {
  const count = t('common.diveCount', { count: section.dives.length });
  const newest = formatDiveDate(section.newestWhen);
  const oldest = formatDiveDate(section.oldestWhen);
  return newest === oldest
    ? `${count} - ${newest}`
    : `${count} - ${t('trips.dateRange', { first: oldest, last: newest })}`;
}

// --- Search ----------------------------------------------------------------

export type DiveSearchEntry = {
  dive: DiveSummary;
  /** Everything the dive can be found by, lowercased, one field per line. */
  text: string;
};

/**
 * Precomputes what each dive can be searched by: site, trip, buddy, dive guide,
 * the dive number, and its date written several ways ("12 Mar 2024", "March",
 * "2024-03-12" and the locale's numeric form, e.g. "12/03/2024"). Building
 * this once per dive list keeps a keystroke from re-formatting every date.
 */
export function buildDiveSearchIndex(
  dives: readonly DiveSummary[]): DiveSearchEntry[] {
  return dives.map((dive) => {
    const date = new Date(dive.when * 1000);
    const fields = [
      dive.siteName,
      dive.tripLocation,
      dive.buddy,
      dive.diveguide,
      dive.number > 0 ? `#${dive.number}` : '',
      formatDiveDate(dive.when),
      formatDiveMonthLong(dive.when),
      date.toISOString().slice(0, 10),
      formatDiveDateNumeric(dive.when),
    ];
    return { dive, text: fields.join('\n').toLowerCase() };
  });
}

/**
 * The dives matching a free-text query. Every whitespace-separated word has to
 * appear somewhere in the dive's searchable fields, so "anna 2024" finds the
 * dives with Anna in 2024. A blank query matches everything. Input order is
 * kept.
 */
export function searchDives(index: readonly DiveSearchEntry[], query: string): DiveSummary[] {
  const words = query.toLowerCase().split(/\s+/).filter((word) => word !== '');
  if (words.length === 0) {
    return index.map((entry) => entry.dive);
  }
  return index
    .filter((entry) => words.every((word) => entry.text.includes(word)))
    .map((entry) => entry.dive);
}

/** "1 dive found", "12 of 340 dives". */
export function searchResultsText(found: number, total: number): string {
  if (found === total) {
    return t('diveList.found', { count: found });
  }
  return t('diveList.foundOf', { found, count: total });
}

/** Five slots, filled according to the dive's 0-5 rating. */
export function ratingStars(rating: number): string {
  const filled = Math.max(0, Math.min(5, Math.round(rating)));
  return '*'.repeat(filled);
}

/**
 * Stand-in rows for the loading skeleton. The views draw them redacted, so only
 * the length of each text matters: it sets the width of the grey bar. The
 * lengths vary a little so the skeleton reads as a list rather than a pattern.
 */
export function skeletonRows(count = 8): DiveRow[] {
  const titles = ['Placeholder site', 'Reef', 'A longer dive site name', 'House reef north'];
  return Array.from({ length: count }, (_, i) => ({
    id: -1 - i,
    title: titles[i % titles.length],
    dateText: '12 Mar 2024',
    timeText: '09:14',
    subtitle: '12 Mar 2024, 09:14',
    numberText: '',
    badgeText: '000',
    depthText: '20.1 m',
    durationText: '42:15',
    mediaCount: 0,
    rating: 0,
    invalid: false,
    planned: false,
    accessibilityLabel: '',
  }));
}

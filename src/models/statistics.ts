// AI-generated (Claude)
// Presentation model of the statistics screen.
//
// Pure functions only - no React, no native module. Every number here comes out
// of `getStatistics()`, i.e. out of the core's statistics.cpp; nothing is
// aggregated in TypeScript, so the totals match desktop Subsurface by
// construction. This file only decides what the tiles say and what the filter
// is. The charts under them are the chart engine's (stats-overview.ts).

import { formatDiveDate } from './date-format';
import type { DiveSummary, StatsFilter, StatsSummary } from './index';
import { formatDepth, formatSac, formatTemperature, type Units } from './units';
import { formatDuration, formatHoursMinutes } from './duration';
import { t } from '@/i18n';

/** One tile in the summary row. */
export type StatTile = {
  key: string;
  label: string;
  value: string;
  /** Secondary line, empty when there is nothing useful to add. */
  detail: string;
};

// --- Summary tiles ---------------------------------------------------------

/**
 * The headline numbers: dives, bottom time, depth, air consumption and how many
 * distinct sites they were spread over. `matched` is the filter's own count, and equals
 * `total.selectionSize` except that the latter drops dives flagged invalid.
 */
export function summaryTiles(summary: StatsSummary, units: Units): StatTile[] {
  const { total } = summary;
  const dives = total.selectionSize;

  return [
    {
      key: 'dives',
      label: t('statistics.tile.dives'),
      value: String(dives),
      detail: diveCountDetail(summary, units),
    },
    {
      key: 'time',
      label: t('statistics.tile.totalTime'),
      value: formatHoursMinutes(total.totalTimeSec),
      detail:
        dives > 0 ? t('statistics.average', { value: formatDuration(Math.round(total.totalTimeSec / dives)) }) : '',
    },
    {
      key: 'depth',
      label: t('statistics.tile.maxDepth'),
      value: dives > 0 ? formatDepth(total.maxDepthMm, units) : '-',
      detail: total.avgDepthMm > 0 ? t('statistics.average', { value: formatDepth(total.avgDepthMm, units) }) : '',
    },
    {
      key: 'sac',
      label: t('statistics.tile.avgSac'),
      value: total.avgSacMlPerMin > 0 ? formatSac(total.avgSacMlPerMin, units) : '-',
      detail: sacRange(total.minSacMlPerMin, total.maxSacMlPerMin, units),
    },
    {
      key: 'sites',
      label: t('statistics.tile.diveSites'),
      value: String(summary.siteCount),
      detail: temperatureRange(summary, units),
    },
    {
      key: 'last',
      label: t('statistics.tile.lastDive'),
      value: summary.lastWhen > 0 ? formatDiveDate(summary.lastWhen) : '-',
      detail: summary.firstWhen > 0 ? t('statistics.first', { date: formatDiveDate(summary.firstWhen) }) : '',
    },
  ];
}

/** Depth past which the legacy summary counts a dive as deep (divesummarymodel.cpp). */
export const DEEP_DIVE_MM = 39000;

/**
 * Under the dive count: what the legacy summary counted beside it - dives on
 * nitrox and dives past 39 m - and how many the filter matched where the core
 * dropped some as invalid.
 */
function diveCountDetail(summary: StatsSummary, units: Units): string {
  const parts: string[] = [];
  if (summary.matched !== summary.total.selectionSize) {
    parts.push(t('statistics.matched', { count: summary.matched }));
  }
  if (summary.nitroxDives > 0) {
    parts.push(t('statistics.onNitrox', { count: summary.nitroxDives }));
  }
  if (summary.deepDives > 0) {
    parts.push(t('statistics.deep', { count: summary.deepDives, depth: formatDepth(DEEP_DIVE_MM, units) }));
  }
  return parts.join(', ');
}

function sacRange(minMlPerMin: number, maxMlPerMin: number, units: Units): string {
  if (minMlPerMin <= 0 || maxMlPerMin <= 0) {
    return '';
  }
  return t('statistics.range', { from: formatSac(minMlPerMin, units), to: formatSac(maxMlPerMin, units) });
}

function temperatureRange(summary: StatsSummary, units: Units): string {
  const { minTempMkelvin, maxTempMkelvin } = summary.total;
  if (minTempMkelvin <= 0 || maxTempMkelvin <= 0) {
    return '';
  }
  return t('statistics.range', {
    from: formatTemperature(minTempMkelvin, units),
    to: formatTemperature(maxTempMkelvin, units),
  });
}

// --- Filters ---------------------------------------------------------------

/** The legacy dive summary's periods, in calendar months back from now. */
export const RECENT_PERIODS = [1, 3, 6, 12] as const;
export type RecentPeriod = (typeof RECENT_PERIODS)[number];

export function periodLabel(months: RecentPeriod): string {
  return months === 1
    ? t('statistics.period.lastMonth')
    : t('statistics.period.months', { count: months });
}

/** The same inside a sentence: "the last 3 months". */
export function spokenPeriod(months: RecentPeriod): string {
  return months === 1
    ? t('statistics.period.spokenLastMonth')
    : t('statistics.period.spoken', { count: months });
}

export type StatsFilterInput = {
  /**
   * Calendar year, or null for every year. A year and a recent period are one
   * choice - when the dives are from - so setting either clears the other.
   */
  year: number | null;
  /** Only the dives of the last so many months, or null. */
  recentMonths?: RecentPeriod | null;
  /** Dive site uuid, or null for every site. Uuids are stable across loads. */
  siteUuid: number | null;
  /** Leaves out planned dives. Off by default: desktop Subsurface counts them. */
  excludePlanned?: boolean;
};

export const NO_FILTER: StatsFilterInput = {
  year: null,
  recentMonths: null,
  siteUuid: null,
  excludePlanned: false,
};

/** Picks a calendar year, or every year; a recent period goes. */
export function withYear(filter: StatsFilterInput, year: number | null): StatsFilterInput {
  return { ...filter, year, recentMonths: null };
}

/** Picks a recent period, or none; a calendar year goes. */
export function withRecentPeriod(filter: StatsFilterInput, months: RecentPeriod | null): StatsFilterInput {
  return { ...filter, recentMonths: months, year: null };
}

/** "Dives after 9 Aug 2026", for the start of a recent period. */
export function periodNote(startWhen: number): string {
  return t('statistics.divesAfter', { date: formatDiveDate(startWhen) });
}

/**
 * Turns the screen's filter state into the module's `StatsFilter`. The module
 * recomputes every number from it - nothing is filtered in JS, which is also
 * what keeps the totals identical to desktop's.
 */
export function toStatsFilter(input: StatsFilterInput): StatsFilter | undefined {
  const filter: StatsFilter = {};
  if (input.year !== null) {
    // Dive timestamps are UTC seconds, so the year bounds are UTC too.
    filter.fromWhen = Date.UTC(input.year, 0, 1) / 1000;
    filter.toWhen = Date.UTC(input.year + 1, 0, 1) / 1000 - 1;
  }
  if (input.recentMonths) {
    // The core works out where the period starts (logbook-stats.cpp, months_before), on the
    // wall clock the dives are logged in, as the legacy summary did.
    filter.recentMonths = input.recentMonths;
  }
  if (input.siteUuid !== null) {
    filter.siteUuid = input.siteUuid;
  }
  if (input.excludePlanned) {
    filter.excludePlanned = true;
  }
  return Object.keys(filter).length > 0 ? filter : undefined;
}

/** The years there are dives in that count, newest first. */
export function diveYears(dives: readonly Pick<DiveSummary, 'when' | 'invalid'>[]): number[] {
  const years = dives
    .filter((dive) => !dive.invalid)
    .map((dive) => new Date(dive.when * 1000).getUTCFullYear());
  return [...new Set(years)].sort((a, b) => b - a);
}

export function isFiltered(input: StatsFilterInput): boolean {
  return (
    input.year !== null ||
    Boolean(input.recentMonths) ||
    input.siteUuid !== null ||
    Boolean(input.excludePlanned)
  );
}

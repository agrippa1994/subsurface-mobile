// AI-generated (Claude)
// Unit tests for the statistics presentation model. Pure TypeScript: the
// numbers come from a synthetic summary, so what is checked here is the
// labelling - the module-driven side (that the numbers themselves are right)
// is tests/statistics.test.ts.

import { describe, expect, it } from 'vitest';

import { inGerman } from '../../tests/harness/german';
import type { Stats, StatsSummary } from './index';
import {
  diveYears,
  isFiltered,
  summaryTiles,
  toStatsFilter,
  NO_FILTER,
  periodLabel,
  periodNote,
  RECENT_PERIODS,
  spokenPeriod,
  withRecentPeriod,
  withYear,
} from './statistics';
import { IMPERIAL_UNITS , METRIC_UNITS } from './units';

function stats(partial: Partial<Stats> = {}): Stats {
  return {
    period: 0,
    selectionSize: 0,
    totalTimeSec: 0,
    totalAverageDepthTimeSec: 0,
    shortestTimeSec: 0,
    longestTimeSec: 0,
    maxDepthMm: 0,
    minDepthMm: 0,
    avgDepthMm: 0,
    combinedMaxDepthMm: 0,
    maxSacMlPerMin: 0,
    minSacMlPerMin: 0,
    avgSacMlPerMin: 0,
    totalSacTimeSec: 0,
    maxTempMkelvin: 0,
    minTempMkelvin: 0,
    combinedTempMkelvin: 0,
    combinedCount: 0,
    isYear: false,
    isTrip: false,
    location: '',
    ...partial,
  };
}

function summary(partial: Partial<StatsSummary> = {}): StatsSummary {
  return {
    total: stats(),
    matched: 0,
    yearly: [],
    monthly: [],
    byTrip: [],
    byType: [],
    byDepth: [],
    byTemp: [],
    timeline: [],
    byDuration: [],
    siteCount: 0,
    firstWhen: 0,
    lastWhen: 0,
    nitroxDives: 0,
    deepDives: 0,
    periodStartWhen: 0,
    ...partial,
  };
}

describe('summaryTiles', () => {
  const filled = summary({
    total: stats({
      selectionSize: 4,
      totalTimeSec: 3 * 3600 + 25 * 60,
      maxDepthMm: 42500,
      avgDepthMm: 18000,
      minTempMkelvin: 278150,
      maxTempMkelvin: 300150,
      avgSacMlPerMin: 15400,
      minSacMlPerMin: 11000,
      maxSacMlPerMin: 21250,
    }),
    matched: 4,
    siteCount: 3,
  });

  it('renders the headline numbers', () => {
    const tiles = summaryTiles(filled, METRIC_UNITS);
    expect(tiles.map((tile) => [tile.label, tile.value])).toEqual([
      ['Dives', '4'],
      ['Total time', '3 h 25 min'],
      ['Max depth', '42.5 m'],
      ['Avg SAC', '15.4 l/min'],
      ['Dive sites', '3'],
      ['Last dive', '-'],
    ]);
    expect(tiles[1].detail).toBe('avg 51:15');
    expect(tiles[2].detail).toBe('avg 18 m');
    expect(tiles[3].detail).toBe('11 l/min to 21.3 l/min');
    expect(tiles[4].detail).toBe('5 C to 27 C');
    const german = inGerman(() => summaryTiles(filled, METRIC_UNITS));
    expect(german[2].value).toBe('42,5 m');
    expect(german[3]).toMatchObject({ value: '15,4 l/min', detail: '11 l/min bis 21,3 l/min' });
  });

  it('converts to imperial', () => {
    const tiles = summaryTiles(filled, IMPERIAL_UNITS);
    expect(tiles[2].value).toBe('139 ft');
    expect(tiles[3].value).toBe('0.54 cuft/min');
    expect(tiles[4].detail).toBe('41 F to 80.6 F');
  });

  it('stays readable with no dives at all', () => {
    const tiles = summaryTiles(summary(), METRIC_UNITS);
    expect(tiles.map((tile) => tile.value)).toEqual(['0', '0 min', '-', '-', '0', '-']);
    expect(tiles.every((tile) => tile.detail === '')).toBe(true);
  });

  it('names the first and last dive, as the legacy summary did', () => {
    // 13 Dec 2011 and 2 Mar 2014, wall clock.
    const tiles = summaryTiles(summary({ firstWhen: 1323758100, lastWhen: 1393761600 }), METRIC_UNITS);
    expect(tiles[5]).toMatchObject({ label: 'Last dive', value: '2 Mar 2014', detail: 'first 13 Dec 2011' });
  });

  it('counts nitrox and deep dives under the dive count, past 39 m in the depth unit', () => {
    const counted = summary({ total: stats({ selectionSize: 4 }), matched: 4, nitroxDives: 2, deepDives: 1 });
    expect(summaryTiles(counted, METRIC_UNITS)[0].detail).toBe('2 on nitrox, 1 past 39 m');
    expect(summaryTiles(counted, IMPERIAL_UNITS)[0].detail).toBe('2 on nitrox, 1 past 128 ft');
  });

  it('names the matched count when invalid dives were dropped', () => {
    const tiles = summaryTiles(summary({ total: stats({ selectionSize: 4 }), matched: 5 }), METRIC_UNITS);
    expect(tiles[0].detail).toBe('5 matched');
  });
});

describe('filters', () => {
  it('turns a year into UTC bounds', () => {
    const filter = toStatsFilter({ year: 2013, siteUuid: null });
    expect(filter).toEqual({ fromWhen: 1356998400, toWhen: 1388534399 });
    expect(new Date(filter!.fromWhen! * 1000).toISOString()).toBe('2013-01-01T00:00:00.000Z');
    expect(new Date(filter!.toWhen! * 1000).toISOString()).toBe('2013-12-31T23:59:59.000Z');
  });

  it('passes the site uuid through and omits an empty filter', () => {
    expect(toStatsFilter({ year: null, siteUuid: 42 })).toEqual({ siteUuid: 42 });
    expect(toStatsFilter({ year: null, siteUuid: null })).toBeUndefined();
    expect(isFiltered({ year: null, siteUuid: null })).toBe(false);
    expect(isFiltered({ year: null, siteUuid: 42 })).toBe(true);
  });

  it('offers the years there are dives in, newest first, but none for an invalid dive', () => {
    const on = (year: number, invalid = false) => ({ when: Date.UTC(year, 5, 1) / 1000, invalid });
    expect(diveYears([on(2019), on(2024), on(2019), on(2026, true)])).toEqual([2024, 2019]);
    expect(diveYears([])).toEqual([]);
  });
});

describe('recent periods', () => {
  it('are one choice with the calendar year', () => {
    const year = withYear(NO_FILTER, 2024);
    const recent = withRecentPeriod(year, 3);
    expect(recent).toMatchObject({ year: null, recentMonths: 3 });
    expect(withYear(recent, 2023)).toMatchObject({ year: 2023, recentMonths: null });
  });

  it('reach the module as recentMonths, for the core to place', () => {
    expect(toStatsFilter(withRecentPeriod(NO_FILTER, 6))).toEqual({ recentMonths: 6 });
    expect(toStatsFilter(withRecentPeriod(NO_FILTER, null))).toBeUndefined();
    expect(isFiltered(withRecentPeriod(NO_FILTER, 1))).toBe(true);
  });

  it('say where the period starts, once the core has worked it out', () => {
    expect(periodNote(1323758100)).toBe('Dives after 13 Dec 2011');
  });

  it('offer the legacy summary periods', () => {
    const labels = ['Last month', '3 months', '6 months', '12 months'];
    expect(RECENT_PERIODS.map(periodLabel)).toEqual(labels);
    expect([spokenPeriod(1), spokenPeriod(3)]).toEqual(['the last month', 'the last 3 months']);
  });
});


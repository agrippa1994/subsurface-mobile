// AI-generated (Claude)
// core/statistics.cpp and the statistics of the API. Upstream has no test for them
// (teststats... are of the charts), so the expectations are worked out by hand here.

import { beforeEach, describe, expect, it } from 'vitest';

import { getStatistics } from '../../modules/ssrf-core/src/core/api/logbook-stats';
import { Fnv1a } from '../../modules/ssrf-core/src/core/api/fnv1a';
import {
  Cylinder,
  Dive,
  DiveLog,
  DiveSite,
  DiveTrip,
  state,
} from '../../modules/ssrf-core/src/core/model';
import {
  calculateStatsSelected,
  calculateStatsSummary,
} from '../../modules/ssrf-core/src/core/statistics';

const DAY = 86400;
/** 2020-12-30 10:00 */
const WHEN = Date.UTC(2020, 11, 30, 10) / 1000;

function dive(changes: Partial<Dive>): Dive {
  const d = new Dive();
  Object.assign(d, { selected: true }, changes);
  state.log.dives.push(d);
  return d;
}

beforeEach(() => {
  state.log = new DiveLog();
});

describe('the totals', () => {
  it('weights the means by the time', () => {
    dive({ when: WHEN, duration: 1800, maxdepth: 20000, meandepth: 10000, sac: 12000 });
    dive({ when: WHEN + DAY, duration: 3600, maxdepth: 30000, meandepth: 16000, sac: 18000 });
    expect(calculateStatsSelected()).toMatchObject({
      selectionSize: 2,
      totalTime: 5400,
      totalAverageDepthTime: 5400,
      shortestTime: 1800,
      longestTime: 3600,
      minDepth: 20000,
      maxDepth: 30000,
      avgDepth: 14000,
      combinedMaxDepth: 50000,
      minSac: 12000,
      maxSac: 18000,
      avgSac: 16000,
      totalSacTime: 5400,
    });
  });

  it('leaves out of a mean what does not know the value', () => {
    dive({ when: WHEN, duration: 1800, meandepth: 10000, sac: 100, mintemp: 280000 });
    dive({ when: WHEN + DAY, duration: 3600, mintemp: 280000, maxtemp: 290001 });
    expect(calculateStatsSelected()).toMatchObject({
      totalTime: 5400,
      totalAverageDepthTime: 1800,
      avgDepth: 10000,
      avgSac: 0,
      totalSacTime: 0,
      minTemp: 280000,
      maxTemp: 290001,
      // (280000 + 0) / 2 for the dive that knows only the lowest, as in the core.
      combinedTemp: 140000 + 285000,
      combinedCount: 2,
    });
  });

  it('counts neither invalid dives nor those not selected', () => {
    dive({ when: WHEN, duration: 60, invalid: true });
    dive({ when: WHEN, duration: 60, selected: false });
    expect(calculateStatsSelected().selectionSize).toBe(0);
    expect(calculateStatsSummary(true).statsYearly).toEqual([]);
    expect(calculateStatsSummary(false).statsYearly).toHaveLength(1);
  });
});

describe('the summary', () => {
  it('has a new month when only the year changes', () => {
    dive({ when: Date.UTC(2020, 0, 5) / 1000 });
    dive({ when: Date.UTC(2020, 0, 6) / 1000 });
    dive({ when: Date.UTC(2021, 0, 5) / 1000 });
    const { statsYearly, statsMonthly } = calculateStatsSummary(true);
    expect(statsYearly.map((s) => [s.period, s.selectionSize, s.isYear])).toEqual([
      [2020, 2, true],
      [2021, 1, true],
    ]);
    expect(statsMonthly.map((s) => [s.period, s.selectionSize])).toEqual([
      [1, 2],
      [1, 1],
    ]);
  });

  it('sorts into depths and temperatures, and names those up to the last', () => {
    dive({ when: WHEN, maxdepth: 9999, mintemp: 273150 + 4999 });
    dive({ when: WHEN + DAY, maxdepth: 10000, mintemp: 273150 + 12000, maxtemp: 273150 + 12000 });
    dive({ when: WHEN + 2 * DAY, maxdepth: 400000 });
    const { statsByDepth, statsByTemp } = calculateStatsSummary(true);
    expect(statsByDepth).toHaveLength(31);
    expect(statsByDepth.slice(0, 3).map((s) => s.selectionSize)).toEqual([3, 1, 1]);
    expect(statsByDepth[30].selectionSize).toBe(1);
    expect(statsByDepth.every((s) => s.isTrip)).toBe(true);
    expect(statsByTemp).toHaveLength(9);
    // Without a temperature a dive is among the coldest.
    expect(statsByTemp.slice(0, 5).map((s) => s.selectionSize)).toEqual([3, 2, 0, 1, 0]);
    expect(statsByTemp.map((s) => s.isTrip)).toEqual([
      true,
      true,
      true,
      true,
      ...Array<boolean>(5).fill(false),
    ]);
  });

  it('has a trip for each run of dives', () => {
    const trip = new DiveTrip();
    trip.location = 'Elba';
    dive({ when: WHEN, duration: 60 });
    expect(calculateStatsSummary(true).statsByTrip.map((s) => s.location)).toEqual(['']);
    dive({ when: WHEN + DAY, duration: 120, divetrip: trip });
    dive({ when: WHEN + 2 * DAY, duration: 120, divetrip: trip });
    const { statsByTrip } = calculateStatsSummary(true);
    expect(statsByTrip.map((s) => [s.location, s.selectionSize, s.totalTime])).toEqual([
      ['All (by trip stats)', 2, 240],
      ['Elba', 2, 240],
    ]);
  });
});

describe('getStatistics', () => {
  it('adds the timeline, the durations and the rows of the old summary', () => {
    const site = new DiveSite();
    site.uuid = 5;
    const ean = new Cylinder();
    ean.gasmix = { o2: 320, he: 0 };
    dive({ when: WHEN, duration: 599, maxdepth: 12000, diveSite: site, cylinders: [ean] });
    dive({ when: WHEN + DAY, duration: 600, maxdepth: 39001, diveSite: site });
    dive({ when: WHEN + 3 * DAY, duration: 20000, maxdepth: 8000 });
    const stats = getStatistics({ filter: { minDepthMm: 9000 } });
    expect(stats).toMatchObject({
      matched: 2,
      siteCount: 1,
      firstWhen: WHEN,
      lastWhen: WHEN + DAY,
      nitroxDives: 1,
      deepDives: 1,
      periodStartWhen: 0,
      timeline: [{ year: 2020, month: 12, dives: 2, totalTimeSec: 1199, maxDepthMm: 39001 }],
    });
    expect(stats.total.selectionSize).toBe(2);
    const all = getStatistics({});
    expect(all.timeline.map(({ year, month }) => [year, month])).toEqual([
      [2020, 12],
      [2021, 1],
    ]);
    expect(all.byDuration).toHaveLength(19);
    expect(all.byDuration.slice(0, 2).map(({ dives }) => dives)).toEqual([1, 1]);
    expect(all.byDuration[18]).toEqual({
      fromMin: 180,
      toMin: null,
      dives: 1,
      totalTimeSec: 20000,
    });
  });
});

it('hashes as 64-bit arithmetic does', () => {
  const values = [0, 1, -1, 4294967295, 2147483647, -2147483648, 273150, 12345];
  const hash = new Fnv1a();
  let expected = 0xcbf29ce484222325n;
  for (const value of values) {
    hash.add(value);
    expected = BigInt.asUintN(64, (expected ^ BigInt.asUintN(64, BigInt(value))) * 0x100000001b3n);
    expected ^= expected >> 32n;
    expect(hash.toString()).toBe(expected.toString(16).padStart(16, '0'));
  }
});

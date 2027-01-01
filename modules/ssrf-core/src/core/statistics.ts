// AI-generated (Claude)
// Port of core/statistics.{h,cpp}: the totals of the dives that are selected, by year, month,
// trip, mode, depth and temperature.

import { DiveMode } from './gas';
import { state, type Dive, type DiveTrip } from './model';
import { clamp, idiv, lrint, toInt } from './numeric';
import { utcMkdate } from './time';
import { mkelvinToC } from './units';

/** m */
const STATS_MAX_DEPTH = 300;
const STATS_DEPTH_BUCKET = 10;
/** C */
const STATS_MAX_TEMP = 40;
const STATS_TEMP_BUCKET = 5;

/** Times in s, depths in mm, SAC in ml per minute, temperatures in mK. */
export class Stats {
  /** The year or the month, 1 to 12. */
  period = 0;
  totalTime = 0;
  /** Of the dives that have a mean depth. */
  totalAverageDepthTime = 0;
  shortestTime = 0;
  longestTime = 0;
  maxDepth = 0;
  minDepth = 0;
  avgDepth = 0;
  combinedMaxDepth = 0;
  maxSac = 0;
  minSac = 0;
  avgSac = 0;
  maxTemp = 0;
  minTemp = 0;
  /** The sum of `combinedCount` dives. */
  combinedTemp = 0;
  combinedCount = 0;
  selectionSize = 0;
  /** Of the dives that have a SAC. */
  totalSacTime = 0;
  isYear = false;
  /** It has a name to show, which is not only so for trips. */
  isTrip = false;

  constructor(public location = '') {}
}

/** The first of each list but the years and months is all dives together. */
export type StatsSummary = {
  statsYearly: Stats[];
  statsMonthly: Stats[];
  statsByTrip: Stats[];
  statsByType: Stats[];
  statsByDepth: Stats[];
  statsByTemp: Stats[];
};

/** A list that starts with one of all dives, which has a name. */
function buckets(names: string[], count: number): Stats[] {
  return Array.from({ length: count }, (_, i) => {
    const stats = new Stats(names[i]);
    stats.isTrip = i < names.length;
    return stats;
  });
}

function processTemperatures({ mintemp, maxtemp }: Dive, stats: Stats): void {
  if (maxtemp && (!stats.maxTemp || maxtemp > stats.maxTemp)) stats.maxTemp = maxtemp;
  if (mintemp && (!stats.minTemp || mintemp < stats.minTemp)) stats.minTemp = mintemp;
  if (mintemp || maxtemp) {
    stats.combinedTemp += mintemp ? idiv(mintemp + maxtemp, 2) : maxtemp;
    stats.combinedCount += 1;
  }
}

function processDive(dive: Dive, stats: Stats): void {
  const { duration, maxdepth, meandepth, sac } = dive;
  stats.selectionSize += 1;
  stats.totalTime += duration;
  if (duration > stats.longestTime) stats.longestTime = duration;
  if (stats.shortestTime === 0 || duration < stats.shortestTime) stats.shortestTime = duration;
  if (maxdepth > stats.maxDepth) stats.maxDepth = maxdepth;
  if (stats.minDepth === 0 || maxdepth < stats.minDepth) stats.minDepth = maxdepth;
  stats.combinedMaxDepth += maxdepth;
  processTemperatures(dive, stats);

  if (!duration) return;
  if (meandepth) {
    const before = stats.totalAverageDepthTime;
    stats.totalAverageDepthTime += duration;
    stats.avgDepth = lrint(
      (before * stats.avgDepth + duration * meandepth) / stats.totalAverageDepthTime,
    );
  }
  // Less than 0.1 l/min is bogus, even with a pSCR.
  if (sac > 100) {
    const sacTime = stats.totalSacTime + duration;
    stats.avgSac = lrint((stats.totalSacTime * stats.avgSac + duration * sac) / sacTime);
    if (sac > stats.maxSac) stats.maxSac = sac;
    if (stats.minSac === 0 || sac < stats.minSac) stats.minSac = sac;
    stats.totalSacTime = sacTime;
  }
}

const last = <T>(items: T[]): T => items[items.length - 1];

export function calculateStatsSummary(selectedOnly: boolean): StatsSummary {
  const yearly: Stats[] = [];
  const monthly: Stats[] = [];
  const byTrip = [new Stats()];
  const byType = buckets(
    ['All (by type stats)', 'Open circuit', 'CCR', 'pSCR', 'Freedive'],
    DiveMode.NUM_DIVEMODE + 1,
  );
  const byDepth = buckets(['All (by max depth stats)'], STATS_MAX_DEPTH / STATS_DEPTH_BUCKET + 1);
  const byTemp = buckets(['All (by min. temp stats)'], STATS_MAX_TEMP / STATS_TEMP_BUCKET + 1);

  let currentYear = -1;
  let currentMonth = 0;
  let trip: DiveTrip | null = null;
  // The dives are in the order of time, so that each year and month is in one piece.
  for (const dive of state.log.dives) {
    if ((selectedOnly && !dive.selected) || dive.invalid) continue;

    const { year, mon } = utcMkdate(dive.when);
    const isNewYear = year !== currentYear || yearly.length === 0;
    if (isNewYear) {
      const stats = new Stats();
      stats.isYear = true;
      stats.period = year;
      yearly.push(stats);
    }
    if (isNewYear || mon + 1 !== currentMonth) {
      const stats = new Stats();
      stats.period = mon + 1;
      monthly.push(stats);
    }
    currentYear = year;
    currentMonth = mon + 1;
    processDive(dive, last(yearly));
    processDive(dive, last(monthly));

    processDive(dive, byType[0]);
    processDive(dive, byType[dive.dcs[0].divemode + 1]);

    const depthBucket = idiv(dive.maxdepth, STATS_DEPTH_BUCKET * 1000);
    processDive(dive, byDepth[0]);
    processDive(dive, byDepth[clamp(depthBucket, 0, byDepth.length - 2) + 1]);

    const tempBucket = idiv(toInt(mkelvinToC(dive.mintemp)), STATS_TEMP_BUCKET);
    processDive(dive, byTemp[0]);
    processDive(dive, byTemp[clamp(tempBucket, 0, byTemp.length - 2) + 1]);

    if (dive.divetrip) {
      if (trip !== dive.divetrip) {
        trip = dive.divetrip;
        const stats = new Stats(trip.location);
        stats.isTrip = true;
        byTrip.push(stats);
      }
      // So that dives without a trip are not in "all", as in the core.
      byTrip[0].isTrip = true;
      byTrip[0].location = 'All (by trip stats)';
      processDive(dive, byTrip[0]);
      processDive(dive, last(byTrip));
    }
  }

  // The ranges up to the deepest and the warmest dive are to be shown, even if empty.
  const maxDepth = Math.min(byDepth[0].maxDepth, STATS_MAX_DEPTH * 1000);
  for (let r = 0; r * STATS_DEPTH_BUCKET * 1000 < maxDepth; r += 1) byDepth[r + 1].isTrip = true;
  const maxTemp = Math.min(toInt(mkelvinToC(byTemp[0].maxTemp)), STATS_MAX_TEMP);
  for (let r = 0; r * STATS_TEMP_BUCKET < maxTemp; r += 1) byTemp[r + 1].isTrip = true;

  return {
    statsYearly: yearly,
    statsMonthly: monthly,
    statsByTrip: byTrip,
    statsByType: byType,
    statsByDepth: byDepth,
    statsByTemp: byTemp,
  };
}

/** Of all selected dives together. */
export function calculateStatsSelected(): Stats {
  const stats = new Stats();
  for (const dive of state.log.dives) {
    if (dive.selected && !dive.invalid) processDive(dive, stats);
  }
  return stats;
}

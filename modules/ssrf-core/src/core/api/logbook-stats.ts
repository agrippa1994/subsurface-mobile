// AI-generated (Claude)
// Port of bindings/logbook-stats.cpp: the statistics of the logbook.

import { state, type Dive } from '../model';
import { clamp, idiv } from '../numeric';
import { calculateStatsSelected, calculateStatsSummary } from '../statistics';
import { utcMkdate } from '../time';
import type { Args } from './args';
import { DiveFilter } from './dive-filter';
import { statsSummaryToJson, statsToJson } from './marshal';
import { statsChart } from './stats-chart';

const STATS_DURATION_BUCKET_MIN = 10;
const STATS_MAX_DURATION_MIN = 180;

/**
 * What the core does not compute, over the same dives:
 *
 * - `timeline`: one entry per calendar month that has dives. The core's monthly statistics
 *   know the month but not the year.
 * - `byDuration`: in buckets of 10 minutes as on the desktop, the last without an end.
 * - `siteCount`: how many dive sites there are among the dives.
 * - The other rows of the desktop's old summary: the first and the last dive, the dives with
 *   a mix richer than air, and those below 39 m.
 */
function extraStatistics(dives: readonly Dive[]) {
  const timeline: {
    year: number;
    month: number;
    dives: number;
    totalTimeSec: number;
    maxDepthMm: number;
  }[] = [];
  const bucketCount = STATS_MAX_DURATION_MIN / STATS_DURATION_BUCKET_MIN + 1;
  const byDuration = Array.from({ length: bucketCount }, (_, i) => ({
    fromMin: i * STATS_DURATION_BUCKET_MIN,
    toMin: i === bucketCount - 1 ? null : (i + 1) * STATS_DURATION_BUCKET_MIN,
    dives: 0,
    totalTimeSec: 0,
  }));
  const sites = new Set<number>();
  let firstWhen = 0;
  let lastWhen = 0;
  let nitroxDives = 0;
  let deepDives = 0;

  for (const d of dives) {
    if (!firstWhen || d.when < firstWhen) firstWhen = d.when;
    if (d.when > lastWhen) lastWhen = d.when;
    if (d.cylinders.some((cyl) => cyl.gasmix.o2 > 210)) nitroxDives += 1;
    if (d.maxdepth > 39000) deepDives += 1;
    if (d.diveSite) sites.add(d.diveSite.uuid);

    const bucket = idiv(idiv(d.duration, 60), STATS_DURATION_BUCKET_MIN);
    const bin = byDuration[clamp(bucket, 0, bucketCount - 1)];
    bin.dives += 1;
    bin.totalTimeSec += d.duration;

    const { year, mon } = utcMkdate(d.when);
    let month = timeline[timeline.length - 1];
    if (!month || month.year !== year || month.month !== mon + 1) {
      month = { year, month: mon + 1, dives: 0, totalTimeSec: 0, maxDepthMm: 0 };
      timeline.push(month);
    }
    month.dives += 1;
    month.totalTimeSec += d.duration;
    month.maxDepthMm = Math.max(month.maxDepthMm, d.maxdepth);
  }

  return {
    timeline,
    byDuration,
    siteCount: sites.size,
    firstWhen,
    lastWhen,
    nitroxDives,
    deepDives,
  };
}

export function getStatistics(args: Args) {
  const filter = new DiveFilter(args);
  // The core's statistics read `selected`, as the CSV export does. Each sets it itself, so
  // there is nothing to put back.
  for (const d of state.log.dives) d.selected = filter.matches(d);
  const matched = state.log.dives.filter((d) => d.selected);
  return {
    ...statsSummaryToJson(calculateStatsSummary(true)),
    total: statsToJson(calculateStatsSelected()),
    matched: matched.length,
    ...extraStatistics(matched.filter((d) => !d.invalid)),
    // So that the screen can say "since 9 Aug 2026".
    periodStartWhen: filter.periodStart(),
  };
}

/** One chart of the configurable statistics, over the dives getStatistics() reads. */
export function getStatsChart(args: Args) {
  const filter = new DiveFilter(args);
  return statsChart(
    args,
    state.log.dives.filter((d) => filter.matches(d)),
  );
}

// AI-generated (Claude)
// Statistics over the dives a filter matches.

export type Stats = {
  /** Year for yearly buckets, month (1-12) for monthly ones, else 0. */
  period: number;
  selectionSize: number;
  totalTimeSec: number;
  totalAverageDepthTimeSec: number;
  shortestTimeSec: number;
  longestTimeSec: number;
  maxDepthMm: number;
  minDepthMm: number;
  avgDepthMm: number;
  combinedMaxDepthMm: number;
  maxSacMlPerMin: number;
  minSacMlPerMin: number;
  avgSacMlPerMin: number;
  totalSacTimeSec: number;
  maxTempMkelvin: number;
  minTempMkelvin: number;
  combinedTempMkelvin: number;
  combinedCount: number;
  isYear: boolean;
  isTrip: boolean;
  location: string;
};

/** One calendar month that has dives, from `StatsSummary.timeline`. */
export type StatsMonth = {
  /** Four-digit year. */
  year: number;
  /** 1-12. */
  month: number;
  dives: number;
  totalTimeSec: number;
  maxDepthMm: number;
};

/** One duration bucket. `toMin` is null on the last, open-ended bucket. */
export type StatsDurationBin = {
  fromMin: number;
  toMin: number | null;
  dives: number;
  totalTimeSec: number;
};

export type StatsSummary = {
  /** Statistics over everything the filter matched. */
  total: Stats;
  matched: number;
  yearly: Stats[];
  /**
   * Grouped by (year, month) in chronological order, but `period` carries only
   * the month - use `timeline` for anything that has to label the year.
   */
  monthly: Stats[];
  byTrip: Stats[];
  /** Indexed by DiveMode + 1; entry 0 is the combined total. */
  byType: Stats[];
  /** 10 m buckets; entry 0 is the combined total. */
  byDepth: Stats[];
  /** 5 C buckets; entry 0 is the combined total. */
  byTemp: Stats[];
  /** Months with dives, chronological. Computed by the bindings, not the core. */
  timeline: StatsMonth[];
  /** 10-minute buckets, the last one open-ended. Bindings, not the core. */
  byDuration: StatsDurationBin[];
  /** Distinct dive sites among the matched dives. Bindings, not the core. */
  siteCount: number;
  /** The earliest and latest matched dive's `when`; 0 when nothing matched. */
  firstWhen: number;
  lastWhen: number;
  /** Matched dives with a cylinder richer than air (legacy summary's "EAN dives"). */
  nitroxDives: number;
  /** Matched dives deeper than 39 m (legacy summary's "Deep dives"). */
  deepDives: number;
  /** With `recentMonths`, the `when` the period starts after; 0 otherwise. */
  periodStartWhen: number;
};

export type StatsFilter = {
  /** Unix seconds, inclusive. */
  fromWhen?: number;
  toWhen?: number;
  siteUuid?: number;
  /** Only the dives of this trip (`Trip.id`). */
  tripId?: number;
  /** Case-insensitive substring match on any tag. */
  tag?: string;
  /** Case-insensitive substring match on buddy or diveguide. */
  buddy?: string;
  minDepthMm?: number;
  maxDepthMm?: number;
  /** Dives flagged invalid are excluded unless this is set. */
  includeInvalid?: boolean;
  /** Leaves out dives that were planned rather than dived. Desktop counts them. */
  excludePlanned?: boolean;
  /**
   * The legacy dive summary's periods: only dives after this many calendar months
   * before now, on the wall clock dives are logged in (DiveSummaryModel::calc).
   */
  recentMonths?: number;
  /** "Now" for `recentMonths`, as a wall-clock `when`. The device's time when absent; for tests. */
  nowWhen?: number;
};

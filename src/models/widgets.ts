// AI-generated (Claude)
// What the home screen and Lock Screen widgets show.
//
// A widget runs in its own process and cannot reach the native module, the
// query cache or anything else the app holds: it renders the props it was last
// handed and nothing more (see src/widgets/). This file turns the dive list
// and the core's statistics into those props. Everything is formatted here, in
// the app, so the widget only lays out strings - its layout function cannot
// import a formatter. Nothing is added up here: a total the diver sees on the
// home screen is the one the Statistics tab has.
//
// Kept free of React Native and expo imports so it runs in the Node test suite.

import { diveRowTitle, latestDive, wasDived } from './dive-list';
import type { DiveSummary, PlotEntry, StatsFilter, StatsSummary } from './index';
import { formatDiveDate, shortMonthName } from './date-format';
import {
  formatDepth,
  formatTemperature,
  inUnit,
  round,
  UNIT_DIGITS,
  type Units,
} from './units';
import { instantOf, wallClockOf } from './wall-clock';
import { formatHours, formatHoursMinutes } from './duration';
import { t } from '@/i18n';

/** One point of the miniature profile: minutes in, depth below the surface (negative). */
export type WidgetProfilePoint = { x: number; y: number };

export type LastDiveWidgetProps = {
  /** False on an empty logbook; every other field is then a placeholder. */
  hasDive: boolean;
  /** "Dive 248", or "" for an unnumbered dive. */
  numberText: string;
  title: string;
  dateText: string;
  depthText: string;
  durationText: string;
  /** "" when the dive has no water temperature. */
  temperatureText: string;
  buddyText: string;
  /** 0 (unrated) to 5, drawn as stars. */
  rating: number;
  /** Down to ~48 points, so the payload stays small. Empty when there is no profile. */
  profile: WidgetProfilePoint[];
  /** Deepest point of `profile`, as a positive number in the display unit. */
  profileMaxDepth: number;
  depthUnit: 'm' | 'ft';
  /** Approximate end of the dive as a real instant, ms since the epoch. See `diveEndInstant`. */
  endedAt: number;
  /** Opens this dive in the app. */
  url: string;
  /**
   * The words the layout shows, in the app's language. The layout runs in the
   * widget extension, which cannot load the translations, so they travel with
   * the props.
   */
  text: {
    /** The Lock Screen line: "18.2 m, 47 min at Blue Hole", or "No dives yet". */
    inline: string;
    /** Above the dive, when it has no number to put there. */
    caption: string;
    rating: string;
    maxDepth: string;
    duration: string;
    water: string;
    buddy: string;
  };
};

export type TotalsPeriodKey = 'all' | 'year' | 'last12';

export type TotalsPeriod = {
  /** "All dives", "2026", "Last 12 months". */
  label: string;
  dives: number;
  /** Total bottom time, e.g. "184 h" or "7.5 h". */
  hoursText: string;
  deepestText: string;
  /** "" when there are no dives in the period. */
  deepestWhere: string;
  longestText: string;
  averageDepthText: string;
  sites: number;
  /** "dive" or "dives", after the big count. */
  divesWord: string;
  /** "12 dives" */
  countText: string;
  /** "12 dives, 18 h underwater" */
  inlineText: string;
  /** "18 h, deepest 32.1 m" */
  summaryText: string;
  /** "18 h underwater" */
  underwaterText: string;
  /** "Deepest 32.1 m" */
  deepestLine: string;
  /** "4 sites" */
  sitesText: string;
  /** "Deepest dive: Blue Hole, 12 Mar 2024", "" with none. */
  deepestDiveText: string;
};

export type TotalsWidgetProps = {
  periods: Record<TotalsPeriodKey, TotalsPeriod>;
  /** Total logged dives, whatever the period. */
  totalDives: number;
  /** The next round dive count (50, 100, 150, ...), for the milestone gauge. */
  nextMilestone: number;
  previousMilestone: number;
  url: string;
  /** Words for the layout; see `LastDiveWidgetProps.text`. */
  text: {
    underwater: string;
    deepest: string;
    longest: string;
    avgDepth: string;
    diveSites: string;
    /** "Next milestone: 150 dives" */
    milestone: string;
    /** "27 to go" */
    toGo: string;
  };
};

export type ActivityMonth = {
  /** "Jan", "Feb", ... */
  label: string;
  dives: number;
};

export type ActivityWidgetProps = {
  /** The last twelve months, oldest first, the current month last. */
  months: ActivityMonth[];
  thisYear: number;
  lastYear: number;
  yearLabel: string;
  /** Hours underwater in the last twelve months, e.g. "42 h". */
  hoursText: string;
  /** The busiest month of the twelve, "" when none had a dive. */
  busiestText: string;
  url: string;
  /** Words for the layout; see `LastDiveWidgetProps.text`. */
  text: {
    caption: string;
    /** "in 2026", after this year's count. */
    inYear: string;
    /** Against last year: "3 more than last year". */
    comparison: string;
    /** "42 h in 12 months" */
    hoursIn12: string;
    none: string;
    lastYear: string;
    months12: string;
    busiest: string;
  };
};

export type SurfaceIntervalWidgetProps = {
  hasDive: boolean;
  /** Approximate end of the last dive, ms since the epoch. */
  endedAt: number;
  title: string;
  dateText: string;
  numberText: string;
  url: string;
  /** Words for the layout; see `LastDiveWidgetProps.text`. */
  text: {
    caption: string;
    title: string;
    /** "since Blue Hole" */
    since: string;
    empty: string;
    noDives: string;
  };
};

/** Every widget's props. */
export type WidgetSnapshot = {
  lastDive: LastDiveWidgetProps;
  totals: TotalsWidgetProps;
  activity: ActivityWidgetProps;
  surfaceInterval: SurfaceIntervalWidgetProps;
};

export type WidgetLinks = {
  /** Builds a deep link into this build of the app, `path` starting with "/". */
  url: (path: string) => string;
};

export type WidgetSnapshotInput = {
  dives: readonly DiveSummary[];
  /** The core's statistics of each period, by `totalsFilters`. */
  stats: Record<TotalsPeriodKey, StatsSummary>;
  /** The newest dive's profile, if it has one. */
  lastProfile?: readonly PlotEntry[] | null;
  /** One unit per quantity, as everywhere in the app. */
  units: Units;
  /** Now, ms since the epoch. */
  now: number;
  links: WidgetLinks;
};


const MAX_PROFILE_POINTS = 48;
const MILESTONE_STEP = 50;

/**
 * When a dive ended, as a real instant. One in the future (an old dive across a
 * zone change, a clock gone wrong) is held at `now` so no widget counts down.
 */
export function diveEndInstant(
  dive: Pick<DiveSummary, 'when' | 'durationSec'>,
  now: number,
): number {
  return Math.min(instantOf(dive.when + dive.durationSec), now);
}

/**
 * Thins a profile out to at most `maxPoints`, keeping the deepest sample of each
 * stretch so the miniature does not lose the dive's maximum.
 */
export function downsampleProfile(
  entries: readonly PlotEntry[],
  units: Units,
  maxPoints = MAX_PROFILE_POINTS,
): WidgetProfilePoint[] {
  if (entries.length === 0) {
    return [];
  }
  const toDepth = (mm: number) => round(inUnit('depth', mm, units), UNIT_DIGITS[units.depth]);
  const toPoint = (entry: PlotEntry): WidgetProfilePoint => ({
    x: Math.round((entry.sec / 60) * 10) / 10,
    // Negative, so a chart that fills from zero draws the dive hanging below the surface.
    y: -toDepth(Math.max(0, entry.depthMm)),
  });

  if (entries.length <= maxPoints) {
    return entries.map(toPoint);
  }

  // First and last are kept as they are: the descent starts and the ascent ends
  // at the surface, and a profile that does not reach it looks cut off.
  const inner = maxPoints - 2;
  const span = (entries.length - 2) / inner;
  const points: WidgetProfilePoint[] = [toPoint(entries[0])];
  for (let bucket = 0; bucket < inner; bucket++) {
    const start = 1 + Math.floor(bucket * span);
    const end = Math.max(start + 1, 1 + Math.floor((bucket + 1) * span));
    let deepest = entries[start];
    for (let i = start + 1; i < end && i < entries.length - 1; i++) {
      if (entries[i].depthMm > deepest.depthMm) {
        deepest = entries[i];
      }
    }
    points.push(toPoint(deepest));
  }
  points.push(toPoint(entries[entries.length - 1]));
  return points;
}

/** The dive's own wall clock year and month, read the way `formatDiveDate` reads it. */
function wallMonth(when: number): { year: number; month: number } {
  const date = new Date(when * 1000);
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() };
}

function monthIndex({ year, month }: { year: number; month: number }): number {
  return year * 12 + month;
}

function numberText(dive: DiveSummary): string {
  return dive.number > 0 ? t('widgets.diveNumber', { number: dive.number }) : '';
}

function diveUrl(dive: DiveSummary, links: WidgetLinks): string {
  // By start time rather than id: ids are process-local and the widget outlives
  // the process (see src/app/(tabs)/dives/at/[when].tsx).
  return links.url(`/dives/at/${dive.when}`);
}

function emptyLastDive(input: WidgetSnapshotInput): LastDiveWidgetProps {
  return {
    hasDive: false,
    numberText: '',
    title: t('widgets.noDives'),
    dateText: t('widgets.noDivesDetail'),
    depthText: '-',
    durationText: '-',
    temperatureText: '',
    buddyText: '',
    rating: 0,
    profile: [],
    profileMaxDepth: 0,
    depthUnit: input.units.depth,
    endedAt: input.now,
    url: input.links.url('/dives'),
    text: lastDiveText(t('widgets.noDives')),
  };
}

/** The labels of the last dive widget, around its one-line summary. */
function lastDiveText(inline: string): LastDiveWidgetProps['text'] {
  return {
    inline,
    caption: t('widgets.lastDive'),
    rating: t('widgets.rating'),
    maxDepth: t('dive.field.maxDepth'),
    duration: t('dive.field.duration'),
    water: t('dive.field.water'),
    buddy: t('dive.field.buddy'),
  };
}

function lastDiveProps(
  dive: DiveSummary | null,
  input: WidgetSnapshotInput,
): LastDiveWidgetProps {
  if (!dive) {
    return emptyLastDive(input);
  }
  const profile = input.lastProfile ? downsampleProfile(input.lastProfile, input.units) : [];
  return {
    hasDive: true,
    numberText: numberText(dive),
    title: diveRowTitle(dive),
    dateText: formatDiveDate(dive.when),
    depthText: formatDepth(dive.maxDepthMm, input.units),
    durationText: formatHoursMinutes(dive.durationSec),
    temperatureText:
      dive.waterTempMkelvin > 0 ? formatTemperature(dive.waterTempMkelvin, input.units) : '',
    buddyText: dive.buddy.trim(),
    rating: Math.max(0, Math.min(5, Math.round(dive.rating))),
    profile,
    profileMaxDepth: profile.reduce((deepest, point) => Math.max(deepest, -point.y), 0),
    depthUnit: input.units.depth,
    endedAt: diveEndInstant(dive, input.now),
    url: diveUrl(dive, input.links),
    text: lastDiveText(
      t('widgets.inline', {
        depth: formatDepth(dive.maxDepthMm, input.units),
        duration: formatHoursMinutes(dive.durationSec),
        title: diveRowTitle(dive),
      }),
    ),
  };
}

/** The dives of each period of the totals: what was dived, and not only planned. */
export function totalsFilters(now: number): Record<TotalsPeriodKey, StatsFilter> {
  const { year, month } = wallMonth(wallClockOf(now));
  const start = (ofYear: number, ofMonth: number) => Date.UTC(ofYear, ofMonth, 1) / 1000;
  return {
    all: { excludePlanned: true },
    year: { excludePlanned: true, fromWhen: start(year, 0), toWhen: start(year + 1, 0) - 1 },
    // Whole months: this one, and the eleven before it.
    last12: { excludePlanned: true, fromWhen: start(year, month - 11) },
  };
}

function totalsFor(
  label: string,
  { total, siteCount }: StatsSummary,
  filter: StatsFilter,
  { dives, units }: WidgetSnapshotInput,
): TotalsPeriod {
  const count = total.selectionSize;
  const deepest = dives.find(
    (dive) =>
      wasDived(dive) &&
      dive.maxDepthMm === total.maxDepthMm &&
      dive.when >= (filter.fromWhen ?? -Infinity) &&
      dive.when <= (filter.toWhen ?? Infinity),
  );
  const hoursText = formatHours(total.totalTimeSec);
  const deepestText = count > 0 ? formatDepth(total.maxDepthMm, units) : '-';
  const deepestWhere = deepest ? `${diveRowTitle(deepest)}, ${formatDiveDate(deepest.when)}` : '';
  const countText = t('common.diveCount', { count });
  return {
    label,
    dives: count,
    hoursText,
    deepestText,
    deepestWhere,
    longestText: count > 0 ? formatHoursMinutes(total.longestTimeSec) : '-',
    averageDepthText: total.avgDepthMm > 0 ? formatDepth(total.avgDepthMm, units) : '-',
    sites: siteCount,
    divesWord: t('widgets.divesWord', { count }),
    countText,
    inlineText: t('widgets.inlineTotals', { dives: countText, hours: hoursText }),
    summaryText: t('widgets.summary', { hours: hoursText, deepest: deepestText }),
    underwaterText: t('widgets.underwaterText', { hours: hoursText }),
    deepestLine: t('widgets.deepestLine', { depth: deepestText }),
    sitesText: t('widgets.sites', { count: siteCount }),
    deepestDiveText: deepestWhere === '' ? '' : t('widgets.deepestDive', { where: deepestWhere }),
  };
}

function totalsProps(input: WidgetSnapshotInput): TotalsWidgetProps {
  const { year } = wallMonth(wallClockOf(input.now));
  const filters = totalsFilters(input.now);
  const period = (key: TotalsPeriodKey, label: string) =>
    totalsFor(label, input.stats[key], filters[key], input);
  const total = input.stats.all.total.selectionSize;
  const previousMilestone = Math.floor(total / MILESTONE_STEP) * MILESTONE_STEP;
  return {
    periods: {
      all: period('all', t('widgets.allDives')),
      year: period('year', String(year)),
      last12: period('last12', t('widgets.last12Months')),
    },
    totalDives: total,
    previousMilestone,
    nextMilestone: previousMilestone + MILESTONE_STEP,
    url: input.links.url('/statistics'),
    text: {
      underwater: t('widgets.underwater'),
      deepest: t('widgets.deepest'),
      longest: t('widgets.longest'),
      avgDepth: t('widgets.avgDepth'),
      diveSites: t('common.diveSites'),
      milestone: t('widgets.milestone', { count: previousMilestone + MILESTONE_STEP }),
      toGo: t('widgets.toGo', { count: previousMilestone + MILESTONE_STEP - total }),
    },
  };
}

function activityProps({ stats, now, links }: WidgetSnapshotInput): ActivityWidgetProps {
  const today = wallMonth(wallClockOf(now));
  const current = monthIndex(today);
  // A dive dated after this month (a clock set wrong) has no bar.
  const months = Array.from({ length: 12 }, (_, index) => {
    const at = current - 11 + index;
    const logged = stats.last12.timeline.find(({ year, month }) => monthIndex({ year, month: month - 1 }) === at);
    return {
      label: shortMonthName((at % 12) + 1),
      dives: logged?.dives ?? 0,
      seconds: logged?.totalTimeSec ?? 0,
    };
  });
  const seconds = months.reduce((sum, month) => sum + month.seconds, 0);
  const inYear = (year: number) =>
    stats.all.yearly.find(({ period }) => period === year)?.selectionSize ?? 0;
  const thisYear = inYear(today.year);
  const lastYear = inYear(today.year - 1);
  const busiest = months.reduce<ActivityMonth | null>(
    (best, month) => (month.dives > 0 && (!best || month.dives >= best.dives) ? month : best),
    null,
  );
  return {
    months: months.map(({ label, dives }) => ({ label, dives })),
    thisYear,
    lastYear,
    yearLabel: String(today.year),
    hoursText: formatHours(seconds),
    busiestText: busiest
      ? t('widgets.busiest', { month: busiest.label, dives: t('common.diveCount', { count: busiest.dives }) })
      : '',
    url: links.url('/statistics'),
    text: {
      caption: t('widgets.activity'),
      inYear: t('widgets.inYear', { year: today.year }),
      comparison:
        thisYear === lastYear
          ? t('widgets.sameAsLastYear', { count: lastYear })
          : thisYear > lastYear
            ? t('widgets.moreThanLastYear', { count: thisYear - lastYear })
            : t('widgets.fewerThanLastYear', { count: lastYear - thisYear }),
      hoursIn12: t('widgets.hoursIn12', { hours: formatHours(seconds) }),
      none: t('widgets.noneIn12'),
      lastYear: t('widgets.lastYear'),
      months12: t('widgets.months12'),
      busiest: t('widgets.busiestLabel'),
    },
  };
}

function surfaceIntervalProps(
  dive: DiveSummary | null,
  input: WidgetSnapshotInput,
): SurfaceIntervalWidgetProps {
  if (!dive) {
    return {
      hasDive: false,
      endedAt: input.now,
      title: t('widgets.noDives'),
      dateText: '',
      numberText: '',
      url: input.links.url('/dives'),
      text: surfaceIntervalText(''),
    };
  }
  return {
    hasDive: true,
    endedAt: diveEndInstant(dive, input.now),
    title: diveRowTitle(dive),
    dateText: formatDiveDate(dive.when),
    numberText: numberText(dive),
    url: diveUrl(dive, input.links),
    text: surfaceIntervalText(t('widgets.since', { title: diveRowTitle(dive) })),
  };
}

function surfaceIntervalText(since: string): SurfaceIntervalWidgetProps['text'] {
  return {
    caption: t('widgets.surfaceIntervalCaption'),
    title: t('widgets.surfaceInterval'),
    since,
    empty: t('widgets.nextDive'),
    noDives: t('widgets.noDives'),
  };
}

export function buildWidgetSnapshot(input: WidgetSnapshotInput): WidgetSnapshot {
  const latest = latestDive(input.dives);
  return {
    lastDive: lastDiveProps(latest, input),
    totals: totalsProps(input),
    activity: activityProps(input),
    surfaceInterval: surfaceIntervalProps(latest, input),
  };
}

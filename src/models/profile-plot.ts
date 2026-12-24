// AI-generated (Claude)
// Presentation model of the dive profile.
//
// The C++ core does the hard part: `getProfile` returns a fully plotted
// `plot_info` - interpolated samples, deco ceilings, per-cylinder pressures -
// in raw core units (mm, mbar, mkelvin, seconds). This file turns that into the
// handful of series a chart draws. Its axes are profile-axes.ts, what the scrubber reads
// out profile-readout.ts. No pixels here: the renderer owns the scales, so the same model
// drives any canvas size and zoom level.
//
// What to draw follows subsurface/profile-widget/ (depth envelope, temperature,
// tank pressure, deco ceiling, event markers); how it is drawn is new, because
// that code is Qt.

import type { DiveEvent, PlotEntry, PlotInfo } from './index';
import { EventSeverity, plotPressureAt } from './index';
import { formatDepth, formatPressure, formatTemperature, type Units } from './units';
import { formatDuration } from './duration';
import { t } from '@/i18n';

export type Point = { sec: number; value: number };

export type Range = { min: number; max: number };

export type PressureSeries = {
  cylinder: number;
  points: Point[];
};

export type ProfileEvent = {
  sec: number;
  name: string;
  severity: EventSeverity;
  /** Depth at that moment, so the marker can sit on the depth curve. */
  depthMm: number;
};

export type ProfilePlot = {
  /** Seconds; the x domain always starts at 0, like the desktop profile. */
  maxSec: number;
  /** Millimetres; the y domain of the depth axis, rounded out by the caller. */
  maxDepthMm: number;
  /** Depth of every plotted sample, in order. */
  depth: Point[];
  /**
   * The calculated deco ceiling, in millimetres: the core's Buehlmann (or VPM-B)
   * ceiling at the gradient factors in Settings (`plot_data::ceiling`, desktop's
   * DiveCalculatedCeiling). Only where it is above zero; empty for a dive that
   * never had one.
   */
  ceiling: Point[];
  /**
   * The ceiling the dive computer reported, in millimetres: its stop depth while
   * it said the diver was in deco, never below the diver (desktop's
   * DiveReportedCeiling, `min(stopdepth, depth)` where `in_deco`), 0 elsewhere.
   * One point per sample so the shape closes against the surface; empty when the
   * computer never reported one.
   */
  dcCeiling: Point[];
  /**
   * Gradient factor of the leading tissue at the depth of the moment, in
   * percent. Empty where the core reported none.
   */
  gfNow: Point[];
  /**
   * Gradient factor the diver would carry on surfacing from that moment, in
   * percent - the "am I clear to ascend" number.
   */
  gfSurface: Point[];
  /**
   * Shared y domain of both gradient factor series, in percent. Starts at 0 and
   * reaches at least 100, so the M-value limit sits at a fixed height instead of
   * the curve renormalising itself per dive.
   */
  gfRange: Range;
  /** Water temperature, in mkelvin. Sparse: dive computers report it rarely. */
  temperature: Point[];
  temperatureRange: Range;
  /** One series per cylinder, in mbar, skipping cylinders with no readings. */
  pressures: PressureSeries[];
  pressureRange: Range;
  events: ProfileEvent[];
  /**
   * Surface interval since the previous dive whose nitrogen this one starts
   * with, in seconds; null for a dive that starts with clean tissues.
   */
  surfaceIntervalSec: number | null;
};

/** Empty plot, for the "no samples" case, so callers need no null checks. */
export const EMPTY_PROFILE_PLOT: ProfilePlot = {
  maxSec: 0,
  maxDepthMm: 0,
  depth: [],
  ceiling: [],
  dcCeiling: [],
  gfNow: [],
  gfSurface: [],
  gfRange: { min: 0, max: 0 },
  temperature: [],
  temperatureRange: { min: 0, max: 0 },
  pressures: [],
  pressureRange: { min: 0, max: 0 },
  events: [],
  surfaceIntervalSec: null,
};

function range(values: number[]): Range {
  if (values.length === 0) {
    return { min: 0, max: 0 };
  }
  return { min: Math.min(...values), max: Math.max(...values) };
}

/**
 * The two gradient factors do not arrive in the same unit, which is the one
 * thing to get right here: `current_gf` is a fraction of the M-value
 * (subsurface/core/profile.cpp:967) while `surface_gf` is already multiplied by
 * 100 (:973). The core's own tooltip does exactly this - `100.0 *
 * entry.current_gf` against a raw `entry.surface_gf` (:1409, :1411).
 *
 * Exported because the profile is not the only consumer: the SSI converter
 * sends both curves too, and a second copy of this factor is exactly the sort
 * of thing that drifts (see src/models/ssi/converter.ts).
 */
export function gfNowPercent(entry: PlotEntry): number {
  return entry.currentGf * 100;
}

/** Rounds a gradient factor axis out to the next 25%, never below 100%. */
function gfAxisMax(values: number[]): number {
  const observed = values.length > 0 ? Math.max(...values) : 0;
  return Math.max(100, Math.ceil(observed / 25) * 25);
}

function depthAt(plot: Point[], sec: number): number {
  if (plot.length === 0) {
    return 0;
  }
  let best = plot[0];
  for (const point of plot) {
    if (Math.abs(point.sec - sec) < Math.abs(best.sec - sec)) {
      best = point;
    }
  }
  return best.value;
}

/**
 * The dive computer's ceiling at one sample: what desktop's DiveReportedCeiling
 * draws (profile-widget/diveprofileitem.cpp) - the stop depth while in deco, but
 * never deeper than the diver is.
 */
export function dcCeilingMm(entry: PlotEntry): number {
  return entry.inDeco && entry.stopdepthMm > 0 ? Math.min(entry.stopdepthMm, entry.depthMm) : 0;
}

/**
 * Which series the profile shows, from Settings. Purely display: every one of
 * them is in each plot_info already, so none of these is part of a profile's
 * query key.
 */
export type ProfileSeries = {
  showGfNow: boolean;
  showGfSurface: boolean;
  /** The ceiling the dive computer reported (desktop: "dive computer reported ceiling"). */
  showDcCeiling: boolean;
  /** The ceiling the core calculates (desktop: "calculated ceiling"). */
  showCalcCeiling: boolean;
  /** Depth gridlines at multiples of three in the depth unit (desktop: "3m based grid"). */
  threeMeterGrid: boolean;
};

/** The core's defaults (core/pref.cpp: dcceiling on, calcceiling and the 3 m grid off). */
export const DEFAULT_PROFILE_SERIES: ProfileSeries = {
  showGfNow: false,
  showGfSurface: false,
  showDcCeiling: true,
  showCalcCeiling: false,
  threeMeterGrid: false,
};

/** A curve the diver can switch on or off. In the order they are told of. */
export type OptionalCurve = {
  key: 'dcCeiling' | 'ceiling' | 'gfNow' | 'gfSurface';
  toggle: keyof ProfileSeries;
  /** As the legend names it. */
  name: () => string;
  /** What VoiceOver says of its highest value, the worst the dive got. */
  peak: (value: number, units: Units) => string;
};

const OPTIONAL_CURVES: readonly OptionalCurve[] = [
  {
    key: 'dcCeiling',
    toggle: 'showDcCeiling',
    name: () => t('profile.computerCeiling'),
    peak: (mm, units) => t('profile.summary.dcCeiling', { depth: formatDepth(mm, units) }),
  },
  {
    key: 'ceiling',
    toggle: 'showCalcCeiling',
    name: () => t('profile.calculatedCeiling'),
    peak: (mm, units) => t('profile.summary.calcCeiling', { depth: formatDepth(mm, units) }),
  },
  {
    key: 'gfNow',
    toggle: 'showGfNow',
    name: () => t('profile.gfAtDepth'),
    peak: (percent) => t('profile.summary.gfNow', { percent: Math.round(percent) }),
  },
  {
    key: 'gfSurface',
    toggle: 'showGfSurface',
    name: () => t('profile.surfaceGf'),
    peak: (percent) => t('profile.summary.gfSurface', { percent: Math.round(percent) }),
  },
];

/** The optional curves this dive has and the diver wants to see. */
export function shownCurves(
  plot: ProfilePlot,
  series: Partial<ProfileSeries>,
): readonly OptionalCurve[] {
  return OPTIONAL_CURVES.filter(({ key, toggle }) => series[toggle] && plot[key].length > 0);
}

/**
 * Builds every series of one profile. `events` come from the dive's
 * divecomputer (`getDive(id).dcs[dcIndex].events`) - `getProfile` does not
 * carry them.
 */
export function buildProfilePlot(pi: PlotInfo, events: DiveEvent[] = []): ProfilePlot {
  if (pi.entry.length === 0) {
    return EMPTY_PROFILE_PLOT;
  }

  const depth: Point[] = pi.entry.map((entry) => ({ sec: entry.sec, value: entry.depthMm }));
  const ceiling: Point[] = pi.entry
    .filter((entry) => entry.ceilingMm > 0)
    .map((entry) => ({ sec: entry.sec, value: entry.ceilingMm }));
  const reported = pi.entry.map((entry) => ({ sec: entry.sec, value: dcCeilingMm(entry) }));
  const dcCeiling = reported.some((point) => point.value > 0) ? reported : [];
  const temperature: Point[] = pi.entry
    .filter((entry) => entry.temperatureMkelvin > 0)
    .map((entry) => ({ sec: entry.sec, value: entry.temperatureMkelvin }));

  // Both are built whether or not the user asked for them: the model stays free
  // of preferences and the chart decides what to draw. The `> 0` guards are the
  // core's own (profile.cpp:1408-1411) - a zero means "not computed", not "no
  // tissue loading".
  const gfNow: Point[] = pi.entry
    .filter((entry) => entry.currentGf > 0)
    .map((entry) => ({ sec: entry.sec, value: gfNowPercent(entry) }));
  const gfSurface: Point[] = pi.entry
    .filter((entry) => entry.surfaceGf > 0)
    .map((entry) => ({ sec: entry.sec, value: entry.surfaceGf }));

  const pressures: PressureSeries[] = [];
  for (let cylinder = 0; cylinder < pi.nrCylinders; cylinder++) {
    const points: Point[] = [];
    pi.entry.forEach((entry, index) => {
      const mbar = plotPressureAt(pi, index, cylinder);
      if (mbar > 0) {
        points.push({ sec: entry.sec, value: mbar });
      }
    });
    if (points.length > 1) {
      pressures.push({ cylinder, points });
    }
  }

  const hidden = (event: DiveEvent) => event.hidden;
  const profileEvents: ProfileEvent[] = events
    .filter((event) => !hidden(event) && event.timeSec <= pi.maxtimeSec)
    .map((event) => ({
      sec: event.timeSec,
      name: event.name,
      severity: event.severity,
      depthMm: depthAt(depth, event.timeSec),
    }));

  return {
    maxSec: Math.max(pi.maxtimeSec, depth[depth.length - 1]?.sec ?? 0),
    maxDepthMm: Math.max(pi.maxDepthMm, ...depth.map((point) => point.value)),
    depth,
    ceiling,
    dcCeiling,
    gfNow,
    gfSurface,
    gfRange: {
      min: 0,
      max: gfAxisMax([...gfNow, ...gfSurface].map((point) => point.value)),
    },
    temperature,
    temperatureRange: range(temperature.map((point) => point.value)),
    pressures,
    pressureRange: range(pressures.flatMap((series) => series.points.map((p) => p.value))),
    events: profileEvents,
    surfaceIntervalSec: pi.surfaceIntervalSec ?? null,
  };
}

// --- Accessibility ---------------------------------------------------------

/**
 * What VoiceOver reads for the diagram. A curve is unreadable to a screen
 * reader and scrubbing it needs a pointer, so the shape is described instead:
 * how deep, how long, when the deepest point was, what the water did, and
 * whether the dive went into deco.
 */
export function profileSummary(
  plot: ProfilePlot,
  units: Units,
  // A curve that is drawn but never spoken does not exist to VoiceOver, so the
  // shown series decide what the summary mentions.
  series: Partial<ProfileSeries> = {}
): string {
  if (plot.depth.length === 0) {
    return t('profile.summary.noSamples');
  }

  const deepest = plot.depth.reduce((best, point) => (point.value > best.value ? point : best));
  const parts = [
    t('profile.summary.maxDepth', { depth: formatDepth(plot.maxDepthMm, units), time: formatDuration(deepest.sec) }),
    t('profile.summary.totalTime', { time: formatDuration(plot.maxSec) }),
  ];

  if (plot.temperature.length > 0) {
    const { min, max } = plot.temperatureRange;
    parts.push(
      min === max
        ? t('profile.summary.waterTemperature', { temperature: formatTemperature(min, units) })
        : t('profile.summary.waterTemperatureRange', {
            min: formatTemperature(min, units),
            max: formatTemperature(max, units),
          })
    );
  }
  if (plot.pressures.length > 0) {
    parts.push(
      t('profile.summary.tankPressure', {
        from: formatPressure(plot.pressureRange.max, units),
        to: formatPressure(plot.pressureRange.min, units),
      })
    );
  }
  if (plot.surfaceIntervalSec !== null) {
    parts.push(
      t('profile.summary.residual', { interval: formatDuration(plot.surfaceIntervalSec) })
    );
  }
  parts.push(
    plot.ceiling.length > 0 || plot.dcCeiling.length > 0
      ? t('profile.summary.deco')
      : t('profile.summary.noDeco')
  );
  for (const { key, peak } of shownCurves(plot, series)) {
    parts.push(peak(Math.max(...plot[key].map((point) => point.value)), units));
  }
  if (plot.events.length > 0) {
    parts.push(t('profile.summary.events', { count: plot.events.length }));
  }

  return t('profile.summary.text', { parts: parts.join(', ') });
}

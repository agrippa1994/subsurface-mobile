// AI-generated (Claude)
// The live surface gradient factor: how desaturated the diver is now, how that
// goes on, and what it will be at a planned next entry.
//
// The numbers come from the core (`surfaceGf` in cpp/bindings/surface-gf.cpp):
// a series of surface GF values, one per step, from the end of a dive. Nothing
// here recomputes tissues. What this file adds is the time axis of the phone
// (the core's times are wall clock written as if UTC), lookups on the series
// ("what at 15:30", "when below 30 %"), the planned entry, and the texts the card and the
// timeline show, so that the two platforms cannot word it differently. The air pressure it
// is computed for is surface-gf-pressure.ts, the chart surface-gf-chart.ts.

import { formatInstantDayMonth, formatInstantTime } from './date-format';
import type { SurfaceGfSeries } from './index';
import { t } from '@/i18n';

// --- The series on the phone's clock ----------------------------------------

export type SurfaceGfTimeline = {
  diveId: number;
  diveNumber: number;
  /** Start of the series, the instant of the profile's last point. */
  startMs: number;
  stepMs: number;
  /** Surface GF in percent, one value per step from startMs. */
  values: readonly number[];
  /** Last instant the series covers. */
  endMs: number;
  /** When surface GF reaches 0 %, null when past the series. */
  gfZeroMs: number | null;
  /** When the tissues are clean (see cpp/API.md), null when past the series. */
  cleanMs: number | null;
  /** The value of the profile's last point. */
  endSurfaceGf: number;
  ambientMbar: number;
  /** Earlier dives left nitrogen in the tissues this dive started with. */
  residual: boolean;
};

/**
 * Puts the core's series on the phone's clock. The core keeps the wall clock of
 * the dive as if it were UTC and no time zone, so this assumes the dive was in
 * the phone's current zone (as the surface interval widget does) - true for the
 * dive that matters, the one just done.
 */
export function toTimeline(series: SurfaceGfSeries, timezoneOffsetMinutes: number): SurfaceGfTimeline {
  const startMs = series.startWhen * 1000 + timezoneOffsetMinutes * 60_000;
  const stepMs = series.stepSec * 1000;
  const at = (sec: number | null) => (sec === null ? null : startMs + sec * 1000);
  return {
    diveId: series.diveId,
    diveNumber: series.diveNumber,
    startMs,
    stepMs,
    values: series.surfaceGf,
    endMs: startMs + Math.max(0, series.surfaceGf.length - 1) * stepMs,
    gfZeroMs: at(series.gfZeroSec),
    cleanMs: at(series.cleanSec),
    endSurfaceGf: series.endSurfaceGf,
    ambientMbar: series.ambientMbar,
    residual: series.residualFromSec !== null,
  };
}

/**
 * Surface GF at an instant, interpolated between steps. Null before the series
 * starts (still diving); past its end the last value, which is 0 % once it
 * reached clean.
 */
export function gfAt(timeline: SurfaceGfTimeline, ms: number): number | null {
  const { values, startMs, stepMs } = timeline;
  if (values.length === 0 || ms < startMs) {
    return null;
  }
  const position = (ms - startMs) / stepMs;
  const index = Math.floor(position);
  if (index >= values.length - 1) {
    return values[values.length - 1];
  }
  const fraction = position - index;
  return values[index] + (values[index + 1] - values[index]) * fraction;
}

/**
 * The first instant at or after `fromMs` when surface GF is at or below
 * `threshold` percent, interpolated between steps. Null when the series never
 * gets there.
 */
export function timeBelow(timeline: SurfaceGfTimeline, threshold: number, fromMs: number): number | null {
  const { values, startMs, stepMs } = timeline;
  if (values.length === 0) {
    return null;
  }
  const from = Math.max(fromMs, startMs);
  const current = gfAt(timeline, from);
  if (current !== null && current <= threshold) {
    return from;
  }
  const first = Math.max(1, Math.ceil((from - startMs) / stepMs));
  for (let i = first; i < values.length; i++) {
    if (values[i] <= threshold) {
      const before = values[i - 1];
      const after = values[i];
      const fraction = before === after ? 1 : (before - threshold) / (before - after);
      return Math.max(from, startMs + (i - 1 + fraction) * stepMs);
    }
  }
  return null;
}

/** What the diver is in at an instant: the stages the card and the timeline name. */
export type SurfaceGfPhase =
  /** Before the series starts: the dive was not over yet. */
  | 'diving'
  /** Some compartment is above ambient pressure. */
  | 'supersaturated'
  /** No compartment above ambient, but nitrogen is still carried over. */
  | 'residual'
  | 'clean';

export function phaseAt(timeline: SurfaceGfTimeline, ms: number): SurfaceGfPhase {
  if (ms < timeline.startMs) {
    return 'diving';
  }
  if (timeline.cleanMs !== null && ms >= timeline.cleanMs) {
    return 'clean';
  }
  if (timeline.cleanMs === null && ms > timeline.endMs) {
    // The series ran out before clean (an explicit horizon): say residual, never clean.
    return 'residual';
  }
  const gf = gfAt(timeline, ms) ?? 0;
  return gf > 0 ? 'supersaturated' : 'residual';
}

/**
 * Points for a sparkline, `count` of them evenly over [fromMs, toMs], each
 * `{ x: 0..1, y: percent }`.
 */
export function samplePoints(
  timeline: SurfaceGfTimeline,
  fromMs: number,
  toMs: number,
  count: number,
): { x: number; y: number; ms: number }[] {
  if (toMs <= fromMs || count < 2) {
    return [];
  }
  const points: { x: number; y: number; ms: number }[] = [];
  for (let i = 0; i < count; i++) {
    const ms = fromMs + ((toMs - fromMs) * i) / (count - 1);
    const y = gfAt(timeline, ms);
    if (y !== null) {
      points.push({ x: i / (count - 1), y, ms });
    }
  }
  return points;
}

/**
 * The span the card's sparkline covers: the end of the dive to a bit after GF
 * 0 % - the part with a shape. The flat tail to "clean" is days of nothing.
 */
export function sparklineSpan(timeline: SurfaceGfTimeline): { fromMs: number; toMs: number } {
  const zero = timeline.gfZeroMs ?? timeline.endMs;
  const toMs = Math.min(timeline.endMs, zero + Math.max(30 * 60_000, (zero - timeline.startMs) * 0.15));
  return { fromMs: timeline.startMs, toMs: Math.max(toMs, timeline.startMs + 60 * 60_000) };
}

// --- Planned entry ----------------------------------------------------------

/** The quick presets, minutes from now. */
export const PLANNED_ENTRY_PRESETS = [
  {
    get label() {
      return t('surfaceGf.preset.minutes', { count: 30 });
    },
    minutes: 30,
  },
  {
    get label() {
      return t('surfaceGf.preset.hours', { count: 1 });
    },
    minutes: 60,
  },
  {
    get label() {
      return t('surfaceGf.preset.hours', { count: 2 });
    },
    minutes: 120,
  },
  {
    get label() {
      return t('surfaceGf.preset.hours', { count: 3 });
    },
    minutes: 180,
  },
] as const;

/** `minutes` from now, rounded up to the next five minutes as dive briefings are. */
export function plannedFromPreset(nowMs: number, minutes: number): number {
  const five = 5 * 60_000;
  return Math.ceil((nowMs + minutes * 60_000) / five) * five;
}

export type PlannedEntry = {
  atMs: number;
  /** Null when the planned time is before the dive ended. */
  gf: number | null;
  /** The planned time is already over. */
  past: boolean;
  /** "In 1 h 20 min at 15:30" or "Was at 15:30". */
  whenText: string;
  /** "Surface GF 18 %" or a line why there is none. */
  gfText: string;
  /** Spoken version of the two. */
  accessibilityLabel: string;
};

export function plannedEntry(
  timeline: SurfaceGfTimeline,
  atMs: number,
  nowMs: number,
): PlannedEntry {
  const gf = gfAt(timeline, atMs);
  const past = atMs < nowMs;
  const clock = formatClock(atMs, nowMs);
  const whenText = past
    ? t('surfaceGf.planned.was', { clock })
    : t('surfaceGf.planned.in', { duration: formatDuration(atMs - nowMs), clock });
  const gfText = gf === null ? t('surfaceGf.planned.beforeEnd') : t('surfaceGf.gf', { gf: formatGf(gf) });
  return {
    atMs,
    gf,
    past,
    whenText,
    gfText,
    accessibilityLabel: t('surfaceGf.planned.accessibility', { when: whenText, gf: gfText }),
  };
}

// --- Texts ------------------------------------------------------------------

/** A surface GF in percent, as the readouts show it: whole percent. */
export function formatGf(gf: number): string {
  return `${Math.max(0, Math.round(gf))} %`;
}

/** "45 min", "2 h 05 min", "1 d 3 h". Never negative. */
export function formatDuration(ms: number): string {
  const minutes = Math.max(0, Math.round(ms / 60_000));
  if (minutes < 60) {
    return t('surfaceGf.duration.minutes', { minutes });
  }
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    return t('surfaceGf.duration.hours', { hours, minutes: String(minutes % 60).padStart(2, '0') });
  }
  return t('surfaceGf.duration.days', { days: Math.floor(hours / 24), hours: hours % 24 });
}

function sameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

/**
 * The phone's local time of day by the device's clock, with the day when it is
 * not today: "15:30", "tomorrow 09:10", "yesterday 22:05", "12 Mar 14:00".
 */
export function formatClock(ms: number, nowMs: number): string {
  const date = new Date(ms);
  const time = formatInstantTime(ms);
  const now = new Date(nowMs);
  if (sameDay(date, now)) {
    return time;
  }
  const tomorrow = new Date(nowMs);
  tomorrow.setDate(now.getDate() + 1);
  if (sameDay(date, tomorrow)) {
    return t('surfaceGf.clock.tomorrow', { time });
  }
  const yesterday = new Date(nowMs);
  yesterday.setDate(now.getDate() - 1);
  if (sameDay(date, yesterday)) {
    return t('surfaceGf.clock.yesterday', { time });
  }
  return `${formatInstantDayMonth(ms, nowMs)} ${time}`;
}

/** Said once wherever the value is shown. */
export function surfaceGfDisclaimer(): string {
  return t('surfaceGf.disclaimer');
}

/** Why one pressure for the whole interval: v1 has no pressure history. */
export function singlePressureNote(): string {
  return t('surfaceGf.singlePressureNote');
}

export function surfaceGfExplainer(): string {
  return t('surfaceGf.explainer');
}

/** What the card on the dive list shows. Null when there is nothing to show. */
export type SurfaceGfCard = {
  phase: Exclude<SurfaceGfPhase, 'clean' | 'diving'>;
  /** Big readout, "42 %". */
  gfText: string;
  gf: number;
  /** "Surfaced 1 h 12 min ago" */
  sinceText: string;
  /** "0 % in 2 h 40 min" or "Clean in 31 h". */
  untilText: string;
  /** "Clean in 1 d 7 h, at tomorrow 04:10". */
  cleanText: string | null;
  /** Planned entry, when one is set and still ahead. */
  planned: PlannedEntry | null;
  /** The surface GF is above the diver's gf high: the model would have kept them down. */
  aboveGfHigh: boolean;
  sparkline: { x: number; y: number }[];
  /** Where now is on the sparkline, 0..1. */
  nowX: number;
  accessibilityLabel: string;
};

export function surfaceGfCard(
  timeline: SurfaceGfTimeline,
  nowMs: number,
  options: { gfHigh: number; plannedEntryMs: number | null },
): SurfaceGfCard | null {
  const phase = phaseAt(timeline, nowMs);
  if (phase === 'clean' || phase === 'diving') {
    return null;
  }
  const gf = gfAt(timeline, nowMs) ?? 0;
  const sinceText = t('surfaceGf.card.since', { duration: formatDuration(nowMs - timeline.startMs) });
  const cleanText =
    timeline.cleanMs !== null
      ? t('surfaceGf.card.cleanAt', {
          duration: formatDuration(timeline.cleanMs - nowMs),
          clock: formatClock(timeline.cleanMs, nowMs),
        })
      : null;
  let untilText: string;
  if (phase === 'supersaturated') {
    untilText =
      timeline.gfZeroMs !== null
        ? t('surfaceGf.card.zeroIn', { duration: formatDuration(timeline.gfZeroMs - nowMs) })
        : t('surfaceGf.card.aboveZero');
  } else {
    untilText =
      timeline.cleanMs !== null
        ? t('surfaceGf.card.residualClean', { duration: formatDuration(timeline.cleanMs - nowMs) })
        : t('surfaceGf.phase.residual');
  }
  const planned =
    options.plannedEntryMs !== null && options.plannedEntryMs >= nowMs
      ? plannedEntry(timeline, options.plannedEntryMs, nowMs)
      : null;
  const span = sparklineSpan(timeline);
  const sparkline = samplePoints(timeline, span.fromMs, span.toMs, 48).map(({ x, y }) => ({ x, y }));
  const nowX = Math.min(1, Math.max(0, (nowMs - span.fromMs) / (span.toMs - span.fromMs)));
  const parts = [t('surfaceGf.gf', { gf: formatGf(gf) }), untilText, sinceText];
  if (planned) {
    parts.push(planned.accessibilityLabel);
  }
  return {
    phase,
    gfText: formatGf(gf),
    gf,
    sinceText,
    untilText,
    cleanText,
    planned,
    aboveGfHigh: gf > options.gfHigh,
    sparkline,
    nowX,
    accessibilityLabel: `${parts.join('. ')}.`,
  };
}

/** The thresholds the "when below" picker offers, percent. */
export const BELOW_THRESHOLDS = [50, 30, 20, 10, 0] as const;

/** "Below 30 %: in 1 h 10 min, 15:40" for the "when below X" readout. */
export function belowText(timeline: SurfaceGfTimeline, threshold: number, nowMs: number): string {
  const at = timeBelow(timeline, threshold, nowMs);
  if (at === null) {
    return t('surfaceGf.below.staysAbove', { threshold });
  }
  if (at <= nowMs) {
    return t('surfaceGf.below.already', { threshold });
  }
  return t('surfaceGf.below.in', { duration: formatDuration(at - nowMs), clock: formatClock(at, nowMs) });
}

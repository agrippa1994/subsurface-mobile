// AI-generated (Claude)
// The timeline of the surface gradient factor as a chart: which span it shows, its axes,
// and the readout over the cursor. No pixels: the renderer owns the scales.

import {
  formatClock,
  formatDuration,
  formatGf,
  gfAt,
  phaseAt,
  type SurfaceGfTimeline,
} from './surface-gf';
import { t } from '@/i18n';

/** The spans the timeline offers, hours after the dive; 'all' is the whole series. */
export const TIMELINE_SPANS = [
  { key: '6h', label: '6 h', hours: 6 },
  { key: '12h', label: '12 h', hours: 12 },
  { key: '24h', label: '24 h', hours: 24 },
  {
    key: 'all',
    get label() {
      return t('surfaceGf.span.all');
    },
    hours: null,
  },
] as const;

export type TimelineSpanKey = (typeof TIMELINE_SPANS)[number]['key'];

/**
 * The window the timeline draws: from the end of the dive for the span, but
 * always reaching `includeMs` (now, the cursor or a planned entry) when it lies
 * further out, and never past the series.
 */
export function timelineWindow(
  timeline: SurfaceGfTimeline,
  span: TimelineSpanKey,
  includeMs: readonly (number | null)[],
): { fromMs: number; toMs: number } {
  const hours = TIMELINE_SPANS.find((entry) => entry.key === span)?.hours ?? null;
  let toMs = hours === null ? timeline.endMs : Math.min(timeline.endMs, timeline.startMs + hours * 3600_000);
  for (const ms of includeMs) {
    if (ms !== null && ms > toMs) {
      toMs = Math.min(timeline.endMs, ms + 30 * 60_000);
    }
  }
  return { fromMs: timeline.startMs, toMs: Math.max(toMs, timeline.startMs + 3600_000) };
}

/** Top of the GF axis: a multiple of 25 with room above the curve and gf high, at least 50. */
export function gfAxisMax(timeline: SurfaceGfTimeline, gfHigh: number): number {
  // The series falls from its first value, so that is its peak.
  const peak = Math.max(gfHigh, timeline.values[0] ?? 0);
  // +5: the line for gf high must not sit on the top edge, where the labels are.
  return Math.max(50, Math.ceil((peak + 5) / 25) * 25);
}

/**
 * Time ticks on whole local hours, spaced so a window has four to eight of
 * them. Returns instants.
 */
export function hourTicks(fromMs: number, toMs: number): number[] {
  const hours = (toMs - fromMs) / 3600_000;
  const step = [1, 2, 3, 6, 12, 24].find((candidate) => hours / candidate <= 8) ?? 24;
  const first = new Date(fromMs);
  first.setMinutes(0, 0, 0);
  if (first.getTime() < fromMs) {
    first.setHours(first.getHours() + 1);
  }
  // Align to the step in local hours, so 3 h ticks read 03:00, 06:00, ...
  while (first.getHours() % step !== 0) {
    first.setHours(first.getHours() + 1);
  }
  const ticks: number[] = [];
  for (const tick = new Date(first); tick.getTime() <= toMs; tick.setHours(tick.getHours() + step)) {
    ticks.push(tick.getTime());
  }
  return ticks;
}

/** The readout over the chart for the cursor's instant. */
export function cursorReadout(
  timeline: SurfaceGfTimeline,
  cursorMs: number,
  nowMs: number,
): { gfText: string; whenText: string; phaseText: string; accessibilityLabel: string } {
  const gf = gfAt(timeline, cursorMs);
  const clock = formatClock(cursorMs, nowMs);
  const delta = cursorMs - nowMs;
  const whenText =
    Math.abs(delta) < 60_000
      ? t('surfaceGf.cursor.now', { clock })
      : delta > 0
        ? t('surfaceGf.cursor.ahead', { clock, duration: formatDuration(delta) })
        : t('surfaceGf.cursor.ago', { clock, duration: formatDuration(-delta) });
  const phase = phaseAt(timeline, cursorMs);
  const phaseText =
    phase === 'diving'
      ? t('surfaceGf.phase.diving')
      : phase === 'supersaturated'
        ? t('surfaceGf.phase.supersaturated')
        : phase === 'residual'
          ? t('surfaceGf.phase.residual')
          : t('surfaceGf.phase.clean');
  const gfText = gf === null ? '-' : formatGf(gf);
  return {
    gfText,
    whenText,
    phaseText,
    accessibilityLabel: t('surfaceGf.cursor.accessibility', { gf: gfText, when: whenText, phase: phaseText }),
  };
}

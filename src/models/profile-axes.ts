// AI-generated (Claude)
// The axes of the dive profile, and its curves cut to the part on screen.

import type { Point, ProfilePlot } from './profile-plot';
import { inUnit, type Units } from './units';
import { decimals } from '@/i18n';

export type Tick<T> = { value: T; label: string };

/** Picks the smallest step from `steps` that keeps the tick count at or under `max`. */
function pickStep(span: number, steps: number[], max: number): number {
  for (const step of steps) {
    if (span / step <= max) {
      return step;
    }
  }
  return steps[steps.length - 1];
}

/**
 * Steps of a grid based on three: 1, 3, 6 and 15 times a power of ten, in the
 * displayed unit - desktop's sensibleInterval() with gridIsMultipleOfThree
 * (profile-widget/divecartesianaxis.cpp). Desktop quantizes in whatever unit
 * the axis shows, so in feet the lines fall on 30, 60, 150 ft, not on feet
 * converted from 3 m.
 */
const THREE_BASED_STEPS = [3, 6, 15, 30, 60, 150, 300];

const DEPTH_STEPS = { m: [5, 10, 20, 30, 50, 100], ft: [10, 20, 30, 50, 100, 200] };
/** Exactly, where `fromUnit` rounds to whole millimetres. */
const MM_PER_UNIT = { m: 1000, ft: 304.8 };

/**
 * Depth gridlines, in millimetres, at round depths in the *displayed* unit -
 * 10 m or 30 ft, not 10 m converted to a ragged number of feet. `threeBased`
 * puts them at multiples of three instead, for divers whose stops are 3 m apart.
 */
export function depthTicks(maxDepthMm: number, units: Units, max = 6, threeBased = false): Tick<number>[] {
  if (maxDepthMm <= 0) {
    return [];
  }
  const span = inUnit('depth', maxDepthMm, units);
  const steps = threeBased ? THREE_BASED_STEPS : DEPTH_STEPS[units.depth];
  const step = pickStep(span, steps, max);

  const ticks: Tick<number>[] = [];
  for (let depth = step; depth <= span; depth += step) {
    ticks.push({ value: depth * MM_PER_UNIT[units.depth], label: `${depth}` });
  }
  return ticks;
}

/** Time gridlines, in seconds, at round minute marks. */
export function timeTicks(maxSec: number, max = 6): Tick<number>[] {
  if (maxSec <= 0) {
    return [];
  }
  const step = pickStep(maxSec / 60, [1, 2, 5, 10, 15, 20, 30, 60, 120], max) * 60;
  const ticks: Tick<number>[] = [];
  for (let sec = step; sec <= maxSec; sec += step) {
    ticks.push({ value: sec, label: `${Math.round(sec / 60)}` });
  }
  return ticks;
}

// --- Windowing and decimation ----------------------------------------------

/**
 * The points of one series inside a time window, thinned to at most `maxCount`.
 *
 * Zooming rebuilds the drawn paths, so a 3000-sample profile would otherwise
 * mean 3000 path segments per frame. Thinning keeps two points per bucket - the
 * shallowest and the deepest - so the envelope survives: a spike never
 * disappears because the sample that carried it fell between strides, which is
 * what plain stride sampling does to a dive profile.
 *
 * The points bracketing the window are kept, so a curve entering or leaving the
 * viewport is still drawn to its edge.
 */
export function windowPoints(
  points: readonly Point[],
  fromSec: number,
  toSec: number,
  maxCount = 600
): Point[] {
  if (points.length === 0) {
    return [];
  }

  let start = 0;
  while (start + 1 < points.length && points[start + 1].sec < fromSec) {
    start++;
  }
  let end = points.length - 1;
  while (end > start && points[end - 1].sec > toSec) {
    end--;
  }

  const inside = points.slice(start, end + 1);
  if (inside.length <= maxCount || maxCount < 4) {
    return inside;
  }

  const buckets = Math.floor(maxCount / 2);
  const out: Point[] = [];
  for (let bucket = 0; bucket < buckets; bucket++) {
    const lo = Math.floor((bucket * inside.length) / buckets);
    const hi = Math.floor(((bucket + 1) * inside.length) / buckets);
    if (hi <= lo) {
      continue;
    }
    let min = inside[lo];
    let max = inside[lo];
    for (let i = lo + 1; i < hi; i++) {
      if (inside[i].value < min.value) {
        min = inside[i];
      }
      if (inside[i].value > max.value) {
        max = inside[i];
      }
    }
    const [first, second] = min.sec <= max.sec ? [min, max] : [max, min];
    out.push(first);
    if (second !== first) {
      out.push(second);
    }
  }
  return out;
}

// --- Band axes -------------------------------------------------------------

/**
 * One label on the axis of a banded series. `position` is where it sits in the
 * band: 0 at the bottom edge, 1 at the top - the renderer owns the pixels.
 */
export type BandLabel = { position: number; label: string };

/**
 * The extremes of a banded series, since that is exactly what the band spans:
 * the series is stretched from its minimum (bottom) to its maximum (top).
 * A flat series is drawn along the bottom edge, so it gets one label there.
 * Values are unit-less like the depth axis; the legend names the unit.
 */
function bandLabels(min: number, max: number): BandLabel[] {
  // A narrow range would print the same integer twice, so it keeps a decimal.
  const digits = max - min < 2 ? 1 : 0;
  const bottom = decimals(min.toFixed(digits));
  const top = decimals(max.toFixed(digits));
  return bottom === top
    ? [{ position: 0, label: bottom }]
    : [
        { position: 0, label: bottom },
        { position: 1, label: top },
      ];
}

/** Axis labels for the temperature band, or none when the dive has no temperature. */
export function temperatureAxis(plot: ProfilePlot, units: Units): BandLabel[] {
  if (plot.temperature.length < 2) {
    return [];
  }
  return bandLabels(
    inUnit('temperature', plot.temperatureRange.min, units),
    inUnit('temperature', plot.temperatureRange.max, units)
  );
}

/** Axis labels for the tank pressure band, or none when no cylinder has readings. */
export function pressureAxis(plot: ProfilePlot, units: Units): BandLabel[] {
  if (plot.pressures.length === 0) {
    return [];
  }
  const displayed = (mbar: number) =>
    Math.round(inUnit('pressure', mbar, units));
  return bandLabels(displayed(plot.pressureRange.min), displayed(plot.pressureRange.max));
}

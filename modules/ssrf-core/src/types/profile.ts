// AI-generated (Claude)
// The plotted profile of a dive.

/** `velocity_t` in core/profile.h. */
export enum Velocity {
  Stable = 0,
  Slow = 1,
  Moderate = 2,
  Fast = 3,
  Crazy = 4,
}

/** `plot_info::dive_type` in core/profile.h. */
export enum ProfileDiveType {
  Air = 0,
  Nitrox = 1,
  Trimix = 2,
  Freediving = 3,
}

/** One plotted sample. All depths in mm, pressures in mbar, temps in mkelvin. */
export type PlotEntry = {
  sec: number;
  depthMm: number;
  temperatureMkelvin: number;
  ceilingMm: number;
  stopdepthMm: number;
  stoptimeSec: number;
  ndlSec: number;
  ttsSec: number;
  rbtSec: number;
  inDeco: boolean;
  /**
   * Subsurface's own NDL, TTS and next stop, from the Buehlmann model with the
   * gradient factors `getProfile` was given, and with the tissues loaded by
   * the earlier dives in the log. The fields above without `Calc` are what the
   * dive computer recorded. All zero in a planner profile.
   */
  ndlCalcSec: number;
  ttsCalcSec: number;
  stoptimeCalcSec: number;
  stopdepthCalcMm: number;
  inDecoCalc: boolean;
  cns: number;
  sac: number;
  smoothedMm: number;
  modMm: number;
  eadMm: number;
  endMm: number;
  eaddMm: number;
  o2pressureMbar: number;
  o2setpointMbar: number;
  scrOcPo2Mbar: number;
  /** Partial pressures in bar. */
  pressures: { o2: number; n2: number; he: number };
  velocity: Velocity;
  speed: number;
  heartbeat: number;
  bearing: number;
  ambpressure: number;
  gfline: number;
  surfaceGf: number;
  currentGf: number;
  density: number;
  icdWarning: boolean;
};

/**
 * Buehlmann gradient factors, in percent, as `getProfile` takes them. The core
 * clamps each to 10-150 and raises `gfHigh` to `gfLow` if the pair is inverted.
 */
export type GradientFactors = {
  gfLow: number;
  gfHigh: number;
};

export type PlotInfo = {
  nr: number;
  nrCylinders: number;
  maxtimeSec: number;
  meanDepthMm: number;
  maxDepthMm: number;
  minPressureMbar: number;
  maxPressureMbar: number;
  minHr: number;
  maxHr: number;
  minTempMkelvin: number;
  maxTempMkelvin: number;
  diveType: ProfileDiveType;
  endtempcoord: number;
  maxpp: number;
  waypointAboveCeiling: boolean;
  entry: PlotEntry[];
  /**
   * Flat arrays of `nr * nrCylinders` millibar readings, indexed exactly like
   * the core does it: `cylinder + sampleIndex * nrCylinders`. Use
   * `plotPressureAt` rather than open-coding the arithmetic.
   */
  pressures: { sensor: number[]; interpolated: number[] };
  /**
   * Seconds on the surface since the previous dive that still loads the
   * tissues at the start of this one; null for a dive with none (a 48h gap,
   * or the first dive). `getProfile` only.
   */
  surfaceIntervalSec?: number | null;
  /**
   * The same calculation run as if the dive had started with clean tissues,
   * one value per `entry`. Null when nothing loaded the tissues, since it would
   * equal the `*Calc` fields. `getProfile` only.
   */
  fresh?: FreshDeco | null;
};

/** Calculated NDL/TTS for a dive started with no residual nitrogen. */
export type FreshDeco = {
  ndlCalcSec: number[];
  ttsCalcSec: number[];
  inDecoCalc: boolean[];
};

/**
 * Cylinder pressure in mbar at one sample, resolving the flat layout the core
 * uses (`cylinder + sampleIndex * nrCylinders`). Falls back to the interpolated
 * series when there is no sensor reading, which is what the desktop profile
 * does when drawing the pressure graph.
 *
 * Lives here rather than in index.ts because it is pure arithmetic over a
 * reply: the app and the Node test suite both use it, and index.ts pulls in the
 * native module.
 */
export function plotPressureAt(pi: PlotInfo, sampleIndex: number, cylinder: number): number {
  if (cylinder < 0 || cylinder >= pi.nrCylinders) {
    return 0;
  }
  const idx = cylinder + sampleIndex * pi.nrCylinders;
  return pi.pressures.sensor[idx] || pi.pressures.interpolated[idx] || 0;
}

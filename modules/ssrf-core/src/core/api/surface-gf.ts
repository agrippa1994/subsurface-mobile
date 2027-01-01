// AI-generated (Claude)
// Port of bindings/surface-gf.cpp: the surface gradient factor after a dive, and how it goes
// on over the surface interval. See API.md (`surfaceGf`).
//
// The tissues at the end of the dive are those of the profile, which keeps them to itself. So
// the dive is loaded here again, the way the profile does it: the dives before it by
// initDecompression(), then its own plotted points in steps of 20 s. The first value of the
// series is therefore the `surfaceGf` of the last point of the profile.

import type { SurfaceGfSeries } from '../../SsrfCore.types';
import {
  addSegment,
  clearDeco,
  DecoState,
  surfaceGradientFactor,
  TISSUES,
  tissueToleranceCalc,
} from '../deco';
import { depthToBar, endtime, getDiveStatusAt, getSurfacePressure } from '../dive';
import { initDecompression } from '../divelist';
import { DivemodeLoop, GasmixLoop } from '../event';
import { DiveMode, GASMIX_AIR } from '../gas';
import { state, type Dive } from '../model';
import { interpolate, lround } from '../numeric';
import { createPlotInfoNew } from '../profile';
import { getInt, requireDive, type Args } from './args';
import { applyGradientFactors } from './gradient-factors';
import { residualInterval } from './profile-plot';

// 500 mbar is about 5500 m above sea level, 1100 mbar a low basin on a day of high pressure.
// Anything outside is a mistake of units.
const MIN_AMBIENT_MBAR = 500;
const MAX_AMBIENT_MBAR = 1100;

const DEFAULT_STEP_SEC = 60;
const MIN_STEP_SEC = 10;
const MAX_STEP_SEC = 600;

// The series goes on for this long after the tissues are clean, for a chart to show the flat
// end. 72 hours cover any day that the core still links: it forgets a dive after 48.
const CLEAN_MARGIN_SEC = 60 * 60;
const MAX_HORIZON_SEC = 72 * 60 * 60;

/**
 * A tissue is clean within this fraction of what it holds in equilibrium with air at the
 * surface. 2 % takes the slowest one about the 48 hours after which the core stops counting.
 */
const CLEAN_EXCESS_FRACTION = 0.02;

/** The step the profile takes between two plotted points. */
const PROFILE_STEP_SEC = 20;

/** In percent, never below 0. The coefficients of the tissues are brought up to date first. */
function surfaceGfPercent(ds: DecoState, dive: Dive, ambientBar: number): number {
  tissueToleranceCalc(ds, dive, ambientBar, false);
  return surfaceGradientFactor(ds, ambientBar);
}

/** The tissue that decides surfaceGfPercent(). */
function leadingCompartment(ds: DecoState, ambientBar: number): number {
  let lead = 0;
  let best = -Infinity;
  for (let ci = 0; ci < TISSUES; ci += 1) {
    const mValue = ds.buehlmannInertgasA[ci] + ambientBar / ds.buehlmannInertgasB[ci];
    const value = (ds.tissueInertgasSaturation[ci] - ambientBar) / (mValue - ambientBar);
    if (value > best) {
      best = value;
      lead = ci;
    }
  }
  return lead;
}

function tissuesClean(ds: DecoState, equilibrium: DecoState): boolean {
  for (let ci = 0; ci < TISSUES; ci += 1) {
    const clean = equilibrium.tissueN2Sat[ci];
    const loading = ds.tissueN2Sat[ci] + ds.tissueHeSat[ci];
    if (loading - clean > CLEAN_EXCESS_FRACTION * clean) return false;
  }
  return true;
}

/** Loads `ds` as the profile has it at its last point. Times in s. */
function tissuesAtDiveEnd(dive: Dive, ds: DecoState): { end: number; surfaceInterval: number } {
  const dc = dive.dcs[0];
  const surfaceInterval = initDecompression(state.log.dives, ds, dive, false);
  const pi = createPlotInfoNew(dive, dc, null);
  if (pi.nr === 0) return { end: 0, surfaceInterval };

  const loopGas = new GasmixLoop(dive, dc);
  const loopMode = new DivemodeLoop(dc);
  const { sec, depth, o2pressure, sac } = pi;
  for (let i = 1; i < pi.nr; i += 1) {
    const [mode, , gasmix] = getDiveStatusAt(dive, dc, sec[i], loopMode, loopGas);
    const t0 = Math.min(sec[i - 1], sec[i]);
    const t1 = Math.max(sec[i - 1], sec[i]);
    let step = PROFILE_STEP_SEC;
    if (t0 !== t1 && t1 - t0 < step) step = t1 - t0;
    for (let t = t0 + step; t <= t1; t += step) {
      const bar = depthToBar(dive, interpolate(depth[i - 1], depth[i], t - t0, t1 - t0));
      addSegment(ds, bar, gasmix, step, o2pressure[i], mode, sac[i], false);
      if (t1 - t < step && t < t1) step = t1 - t;
    }
  }
  return { end: sec[pi.nr - 1], surfaceInterval };
}

const round2 = (value: number): number => lround(value * 100.0) / 100.0;

export function surfaceGf(args: Args): SurfaceGfSeries {
  applyGradientFactors(args);
  const dive = requireDive(args);
  const surfaceMbar = getSurfacePressure(dive);
  const ambientMbar = getInt(args, 'ambientMbar', surfaceMbar, MIN_AMBIENT_MBAR, MAX_AMBIENT_MBAR);
  const step = getInt(args, 'stepSec', DEFAULT_STEP_SEC, MIN_STEP_SEC, MAX_STEP_SEC);
  const horizon = getInt(args, 'horizonSec', 0, 0, MAX_HORIZON_SEC);

  const ds = new DecoState();
  const { end, surfaceInterval } = tissuesAtDiveEnd(dive, ds);
  const ambientBar = ambientMbar / 1000.0;
  // What the last point of the profile shows, at the dive's own surface pressure.
  const endSurfaceGf = surfaceGfPercent(ds.clone(), dive, surfaceMbar / 1000.0);

  const equilibrium = new DecoState();
  clearDeco(equilibrium, ambientBar, false);

  const series: number[] = [];
  const leading: number[] = [];
  let gfZero: number | null = null;
  let clean: number | null = null;
  let limit = horizon || MAX_HORIZON_SEC;
  for (let t = 0; ; t += step) {
    const gf = surfaceGfPercent(ds, dive, ambientBar);
    series.push(round2(gf));
    leading.push(leadingCompartment(ds, ambientBar));
    if (gfZero === null && gf <= 0.0) gfZero = t;
    if (clean === null && tissuesClean(ds, equilibrium)) {
      clean = t;
      if (!horizon) limit = Math.min(MAX_HORIZON_SEC, t + CLEAN_MARGIN_SEC);
    }
    if (t + step > limit) break;
    addSegment(ds, ambientBar, GASMIX_AIR, step, 0, DiveMode.OC, 0, false);
  }

  return {
    diveId: dive.id,
    diveNumber: dive.number,
    diveWhen: dive.when,
    diveEndWhen: endtime(dive),
    startWhen: dive.when + end,
    diveSurfaceMbar: surfaceMbar,
    ambientMbar,
    stepSec: step,
    endSurfaceGf: round2(endSurfaceGf),
    surfaceGf: series,
    leadingCompartment: leading,
    gfZeroSec: gfZero,
    cleanSec: clean,
    residualFromSec: residualInterval(surfaceInterval),
  };
}

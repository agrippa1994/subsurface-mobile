// AI-generated (Claude)
// Port of core/planner.{h,cpp}: turns the entered part of a dive into a dive with its
// ascent. The notes that go with it are written in plannernotes.ts.

import {
  calcCrushingPressure,
  clearDeco,
  decoAllowedDepth,
  addSegment,
  DecoStateCache,
  nuclearRegeneration,
  regressiona,
  regressionb,
  resetRegression,
  setGf,
  setVpmbConservatism,
  tissueToleranceCalc,
  updateRegression,
  vpmbNextGradient,
  vpmbStartGradient,
  type DecoState,
} from './deco';
import {
  addGasSwitchEvent,
  depthToAtm,
  depthToBar,
  depthToMbar,
  getCylinder,
  getCylinderIndex,
  getDc,
  getDiveStatusAt,
  getEffectiveDivemode,
  getGasmixAtTime,
  getOrCreateCylinder,
  isCylinderUseAppropriate,
} from './dive';
import { addEvent, fixupDcDuration, prepareSample } from './divecomputer';
import { initDecompression } from './divelist';
import { findBestGasmixMatch, isOc, resetCylinders, SURFACE_AIR_CYLINDER } from './equipment';
import { reportError } from './errors';
import { DivemodeLoop, GasmixLoop } from './event';
import {
  DiveMode,
  gasCompressibilityFactor,
  gasName,
  getO2,
  isRebreatherMode,
  sameGasmix,
  type GasMix,
} from './gas';
import { SampleEvent, state, type Cylinder, type Dive, type DiveComputer } from './model';
import { idiv, interpolate, lrint, toInt } from './numeric';
import { addPlanToNotes } from './plannernotes';
import { DecoMode, LengthUnit, prefDecoMode, prefs } from './prefs';
import { ATM_MBAR, ftLiteral, mOrFt } from './units';

// --- The plan --------------------------------------------------------------------

/** A waypoint: at `time` the diver has reached `depth`. At time 0 it only offers a gas. */
export class DiveDataPoint {
  /** mbar */
  minimumGas = 0;

  constructor(
    /** s since the start */
    public time = 0,
    /** mm */
    public depth = 0,
    public cylinderid = 0,
    /** mbar */
    public setpoint = 0,
    /** By the diver, and not computed. */
    public entered = false,
    public divemode: DiveMode = DiveMode.OC,
  ) {}
}

export class DivePlan {
  when = 0;
  /** mbar */
  surfacePressure = 0;
  /** ml per minute */
  bottomsac = 0;
  decosac = 0;
  /** g per 10 l */
  salinity = 0;
  /** percent */
  gflow = 0;
  gfhigh = 0;
  vpmbConservatism = 0;
  dp: DiveDataPoint[] = [];
  /**
   * The gradient factors a VPM-B plan amounts to. Always 0, as in the core: trialAscent() is
   * the only one to call updateRegression(), and puts the state back after it.
   */
  effGflow = 0;
  effGfhigh = 0;
  /** s */
  surfaceInterval = 0;
}

/** A copy that plan() can add its stops to. */
export function cloneDivePlan(plan: DivePlan): DivePlan {
  const copy = Object.assign(new DivePlan(), plan);
  copy.dp = plan.dp.map((dp) => Object.assign(new DiveDataPoint(), dp));
  return copy;
}

/** The names are those of the JSON API. */
export enum PlannerError {
  OK = 'ok',
  TIMEOUT = 'timeout',
  INAPPROPRIATE_GAS = 'inappropriateGas',
  NO_SUITABLE_BAILOUT_GAS = 'noSuitableBailoutGas',
  RECREATIONAL_EXCEEDS_NDL = 'recreationalExceedsNdl',
}

/** mm and s */
export type DecoStop = { depth: number; time: number };

/** Appends a waypoint `duration` after the last one. */
export function planAddSegment(
  plan: DivePlan,
  duration: number,
  depth: number,
  cylinderid: number,
  po2: number,
  entered: boolean,
  divemode: DiveMode,
): void {
  let time = duration;
  let last = 0;
  for (const dp of plan.dp) if (dp.time > last) last = dp.time;
  time += last;
  const setpoint = divemode === DiveMode.CCR ? po2 : 0;
  plan.dp.push(new DiveDataPoint(time, depth, cylinderid, setpoint, entered, divemode));
}

// --- Constants -------------------------------------------------------------------

/** s */
const BASE_TIMESTEP = 2;
const BACKGAS_BREAK_O2_DURATION = 12 * 60;
const BACKGAS_BREAK_DURATION = 6 * 60;
const HOUR = 3600;

const STOPS_METRIC = [
  0, 3, 6, 9, 12, 15, 18, 21, 24, 27, 30, 33, 36, 39, 42, 45, 48, 51, 54, 57, 60, 63, 66, 69, 72,
  75, 78, 81, 84, 87, 90, 100, 110, 120, 130, 140, 150, 160, 170, 180, 190, 200, 220, 240, 260, 280,
  300, 320, 340, 360, 380,
].map((m) => m * 1000);
const STOPS_IMPERIAL = [
  0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 110, 120, 130, 140, 150, 160, 170, 180, 190, 200, 210,
  220, 230, 240, 250, 260, 270, 280, 290, 300, 333, 367, 400, 433, 467, 500, 533, 567, 600, 633,
  667, 733, 800, 867, 933, 1000, 1067, 1133, 1200, 1267,
].map(ftLiteral);

/** The depths one may stop at, in metres or feet, and without 3 m if the last one is at 6. */
function decoStopLevels(): number[] {
  const metric = prefs.units.length === LengthUnit.METERS;
  const levels = (metric ? STOPS_METRIC : STOPS_IMPERIAL).slice();
  if (prefs.lastStop) levels[1] = 0;
  return levels;
}

// --- Tissues over the entered part -------------------------------------------------

/** The cylinder in use at a time during the dive: the first, unless an event says otherwise. */
export function getCylinderidAtTime(dive: Dive, dc: DiveComputer, time: number): number {
  let index = 0;
  for (const event of dc.events) {
    if (event.time > time) break;
    if (event.name === 'gaschange') index = getCylinderIndex(dive, event, dc);
  }
  return index;
}

function interpolateTransition(
  ds: DecoState,
  dive: Dive,
  t0: number,
  t1: number,
  d0: number,
  d1: number,
  gasmix: GasMix,
  po2: number,
  divemode: DiveMode,
): void {
  for (let t = t0; t < t1; t += 1) {
    const depth = interpolate(d0, d1, t - t0, t1 - t0);
    addSegment(ds, depthToBar(dive, depth), gasmix, 1, po2, divemode, prefs.bottomsac, true);
  }
  if (d1 > d0) calcCrushingPressure(ds, depthToBar(dive, d1));
}

/**
 * Loads the tissues with the dive as far as it has samples, after the dives before it in the
 * log. Returns the surface interval, 0 where the cache had those.
 */
function tissueAtEnd(ds: DecoState, dive: Dive, dc: DiveComputer, cache: DecoStateCache): number {
  let surfaceInterval = 0;
  if (cache.filled) {
    cache.restore(ds, true);
  } else {
    surfaceInterval = initDecompression(state.log.dives, ds, dive, true);
    cache.cache(ds);
  }
  const samples = dc.samples;
  if (samples.length === 0) return 0;

  const loopGas = new GasmixLoop(dive, dc);
  const loopMode = new DivemodeLoop(dc);
  let lastDepth = 0;
  let t0 = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const setpoint = samples.setpoint.get(i === 0 ? 0 : i - 1);
    const t1 = samples.time.get(i);
    const depth = samples.depth.get(i);
    const gas = getGasmixAtTime(dive, dc, t0);
    if (i > 0) lastDepth = samples.depth.get(i - 1);

    // The ceiling in the deeper portion of a multilevel dive is sometimes critical for the
    // VPM-B Boyle's law compensation, so it is looked at before each ascent of the bottom
    // portion. It may be deepest while ascending, but tests indicate that this is only
    // marginally deeper. firstCeilingPressure is not set here: it would interfere with the
    // ceiling at the end of the bottom portion. The value is kept for later.
    if (prefDecoMode(true) === DecoMode.VPMB && lastDepth > depth) {
      nuclearRegeneration(ds, t0);
      vpmbStartGradient(ds);
      const tolerance = tissueToleranceCalc(ds, dive, depthToBar(dive, lastDepth), true);
      const ceiling = decoAllowedDepth(tolerance, dive.surfacePressure / 1000.0, dive, true);
      const pressure = depthToMbar(dive, ceiling);
      if (pressure > ds.maxBottomCeilingPressure) ds.maxBottomCeilingPressure = pressure;
    }

    const [divemode] = getDiveStatusAt(dive, dc, t0 + 1, loopMode, loopGas);
    interpolateTransition(ds, dive, t0, t1, lastDepth, depth, gas, setpoint, divemode);
    t0 = t1;
  }
  return surfaceInterval;
}

// --- From the plan to a dive ---------------------------------------------------------

/** Takes what a segment uses from the cylinder. Depths in mm, the SAC in ml per minute. */
function updateCylinderPressure(
  dive: Dive,
  oldDepth: number,
  newDepth: number,
  duration: number,
  sac: number,
  cyl: Cylinder,
  inDeco: boolean,
  divemode: DiveMode,
): void {
  if (cyl === SURFACE_AIR_CYLINDER) return;
  const factor = divemode === DiveMode.PSCR ? prefs.pscrRatio : 1000;
  const meanDepth = idiv(oldDepth + newDepth, 2);
  const gasUsed = lrint((((depthToAtm(dive, meanDepth) * sac) / 60) * duration * factor) / 1000);
  cyl.gasUsed += gasUsed;
  if (inDeco) cyl.decoGasUsed += gasUsed;
  if (cyl.size) {
    cyl.end -= lrint(
      ((gasUsed * 1000.0) / cyl.size) * gasCompressibilityFactor(cyl.gasmix, cyl.end / 1000.0),
    );
  }
}

/** Adds a sample and returns its index. */
function createSample(dc: DiveComputer, time: number, depth: number, entered: boolean): number {
  const index = prepareSample(dc);
  dc.samples.time.set(index, time);
  dc.samples.depth.set(index, depth);
  dc.samples.manuallyEntered.set(index, entered ? 1 : 0);
  dc.samples.sac.set(index, entered ? prefs.bottomsac : prefs.decosac);
  return index;
}

/** Overwrites the cylinders' use, the samples and the events of the dive with the plan's. */
function createDiveFromPlan(plan: DivePlan, dive: Dive, dc: DiveComputer, trackGas: boolean): void {
  if (plan.dp.length === 0) return;
  dive.salinity = plan.salinity;
  resetCylinders(dive, trackGas);
  dc.when = dive.when = plan.when;
  dc.surfacePressure = plan.surfacePressure;
  dc.salinity = plan.salinity;
  dc.samples.clear();
  dc.events = [];

  // No waypoint stands for time 0, so its sample is made here. Its setpoint comes from the
  // next waypoint.
  let cyl = getOrCreateCylinder(dive, 0);
  const samples = dc.samples;
  let sample = prepareSample(dc);
  samples.sac.set(sample, prefs.bottomsac);
  if (trackGas && cyl.workingpressure) samples.pressure[0].set(sample, cyl.end);
  samples.manuallyEntered.set(sample, 1);

  let type = dc.divemode;
  let oldPo2 = 0;
  let lastTime = 0;
  let lastManualPoint = 0;
  let lastDepth = 0;
  let lastCylid = 0;
  for (const dp of plan.dp) {
    if (dp.time === 0) continue; // only says that a gas is available
    const po2 = dp.setpoint;
    if (oldPo2 !== po2) {
      if (dp.divemode === type) addEvent(dc, lastTime, SampleEvent.PO2, 0, po2, 'SP change');
      oldPo2 = po2;
    }

    if (dp.cylinderid !== lastCylid) {
      // The new gas needs a first sample, but only if the switch takes time. Else a sample a
      // second after the last one would be later than the waypoint's own.
      const switchTakesTime = dp.time > lastTime;
      const switchTime = switchTakesTime ? lastTime + 1 : lastTime;
      addGasSwitchEvent(dive, dc, switchTime, dp.cylinderid);
      cyl = getCylinder(dive, dp.cylinderid);
      samples.setpoint.set(sample, po2);
      if (po2) samples.o2sensor[0].set(sample, po2);
      type = getEffectiveDivemode(dc, cyl);
      if (switchTakesTime) sample = createSample(dc, switchTime, lastDepth, dp.entered);
      lastCylid = dp.cylinderid;
    }
    if (dp.divemode !== type) {
      type = dp.divemode;
      if (
        (dc.divemode === DiveMode.CCR && prefs.allowOcGasAsDiluent && isOc(cyl)) ||
        dc.divemode === DiveMode.PSCR
      ) {
        addEvent(dc, lastTime, SampleEvent.BOOKMARK, 0, type, 'modechange');
      }
    }

    // The setpoint counts from the beginning of this segment on.
    samples.setpoint.set(sample, po2);
    sample = createSample(dc, dp.time, dp.depth, dp.entered);
    samples.setpoint.set(sample, po2);
    if (dp.entered) lastManualPoint = dp.time;
    lastDepth = dp.depth;
    lastTime = dp.time;

    if (trackGas) {
      const before = sample - 1;
      // The gas of a leg on a closed loop is not counted.
      if (!samples.setpoint.get(before)) {
        updateCylinderPressure(
          dive,
          samples.depth.get(before),
          dp.depth,
          dp.time - samples.time.get(before),
          dp.entered ? plan.bottomsac : plan.decosac,
          cyl,
          !dp.entered,
          type,
        );
      }
      if (cyl.workingpressure) samples.pressure[0].set(sample, cyl.end);
    }
  }
  dc.lastManualTime = lastManualPoint;
}

// --- The ascent --------------------------------------------------------------------

type GasChange = { depth: number; gasidx: number };

type GasList = {
  /** The shallowest first. */
  gaschanges: GasChange[];
  /** The best one to start the ascent with, -1 for the one in use. */
  ascentCylinder: number;
  inappropriateUse: boolean;
};

/** mbar, where a "cylinder" stands for a change of setpoint, named "SP 1.3". Else 0. */
function setpointChange(dive: Dive, cylinderid: number): number {
  const description = getCylinder(dive, cylinderid).description;
  if (!description.startsWith('SP ')) return 0;
  const setpoint = parseFloat(description.slice(3));
  // The core reads a float, which cuts 1.3 to 1299.
  return Number.isFinite(setpoint) ? toInt(Math.fround(setpoint) * 1000.0) : 0;
}

/** What the waypoints at time 0 offer for the ascent from `depth` on, the shallowest first. */
function analyzeGaslist(
  plan: DivePlan,
  dive: Dive,
  dcNr: number,
  depth: number,
  ccr: boolean,
): GasList {
  const gaschanges: GasChange[] = [];
  const dc = getDc(dive, dcNr);
  let best: DiveDataPoint | undefined;
  let totalTimeZero = true;
  let inappropriateUse = false;
  for (const dp of plan.dp) {
    if (!isCylinderUseAppropriate(dc, getCylinder(dive, dp.cylinderid), false)) {
      inappropriateUse = true;
    }
    if (dp.time !== 0 || !totalTimeZero || ccr !== setpointChange(dive, dp.cylinderid) > 0) {
      totalTimeZero = false;
    } else if (dp.depth <= depth) {
      let at = gaschanges.findIndex((change) => dp.depth < change.depth);
      if (at < 0) at = gaschanges.length;
      gaschanges.splice(at, 0, { depth: dp.depth, gasidx: dp.cylinderid });
    } else if (!best || dp.depth < best.depth) {
      best = dp; // a better mix to start the ascent with
    }
  }
  return { gaschanges, ascentCylinder: best ? best.cylinderid : -1, inappropriateUse };
}

/**
 * The first `count` stop depths and those of the gas changes in one ascending list. Where the
 * two meet there is one level less, and the list starts with zeros instead: its length is
 * what the caller's index counts on.
 */
function sortStops(stops: number[], count: number, changes: GasChange[]): number[] {
  const merged = stops.slice(0, count);
  const unmatched = new Set(merged);
  for (const { depth } of changes) {
    // Two gases that are switched to at the same depth have a level each.
    if (!unmatched.delete(depth)) merged.push(depth);
  }
  merged.sort((a, b) => a - b);
  const padding = count + changes.length - merged.length;
  return [...new Array<number>(padding).fill(0), ...merged];
}

/** mm per second at a depth, by the share of the average depth it is. */
export function ascentVelocity(depth: number, avgDepth: number, _bottomTime: number): number {
  if (depth * 4 > avgDepth * 3) return prefs.ascrate75;
  if (depth * 2 > avgDepth) return prefs.ascrate50;
  return depth > 6000 ? prefs.ascratestops : prefs.ascratelast6m;
}

const SAFETY_STOP_DEPTH = 5000;
const SAFETY_STOP_DURATION = 180;

function trackAscentGas(
  from: number,
  dive: Dive,
  cylinderId: number,
  avgDepth: number,
  bottomTime: number,
  withSafetyStop: boolean,
  divemode: DiveMode,
): void {
  const cylinder = getCylinder(dive, cylinderId);
  const consume = (oldDepth: number, newDepth: number, duration: number) =>
    updateCylinderPressure(
      dive,
      oldDepth,
      newDepth,
      duration,
      prefs.decosac,
      cylinder,
      true,
      divemode,
    );
  let safetyStop = withSafetyStop;
  let depth = from;
  while (depth > 0) {
    const delta = Math.min(ascentVelocity(depth, avgDepth, bottomTime) * BASE_TIMESTEP, depth);
    consume(depth, depth - delta, BASE_TIMESTEP);
    if (depth <= SAFETY_STOP_DEPTH && depth >= SAFETY_STOP_DEPTH - delta && safetyStop) {
      consume(SAFETY_STOP_DEPTH, SAFETY_STOP_DEPTH, SAFETY_STOP_DURATION);
      safetyStop = false;
    }
    depth -= delta;
  }
}

/** What an ascent goes on with, the same for every trial of a stop. */
type Leg = {
  avgDepth: number;
  bottomTime: number;
  gasmix: GasMix;
  /** mbar */
  po2: number;
  /** bar */
  surfacePressure: number;
  divemode: DiveMode;
};

/** Reused, because a plan tries hundreds of ascents and none within another. */
const trialCache = new DecoStateCache();

/** Whether the ascent to the next stop, after a wait, stays below the ceiling. */
function trialAscent(
  ds: DecoState,
  waitTime: number,
  from: number,
  stoplevel: number,
  dive: Dive,
  leg: Leg,
): boolean {
  trialCache.cache(ds);
  const clear = tryAscent(ds, waitTime, from, stoplevel, dive, leg);
  trialCache.restore(ds, false);
  return clear;
}

function tryAscent(
  ds: DecoState,
  waitTime: number,
  from: number,
  stoplevel: number,
  dive: Dive,
  leg: Leg,
): boolean {
  const { avgDepth, bottomTime, gasmix, po2, surfacePressure, divemode } = leg;
  const vpmb = prefDecoMode(true) === DecoMode.VPMB;
  if (waitTime) {
    const pressure = depthToBar(dive, from);
    addSegment(ds, pressure, gasmix, waitTime, po2, divemode, prefs.decosac, true);
  }
  // For consistency with other VPM-B implementations, the ascent does not start while the
  // ceiling is deeper than the next stop: the offgasing on the way is ignored. On-gassing on
  // the way may still break the ceiling, which the loop looks for.
  if (vpmb) {
    const tolerance = tissueToleranceCalc(ds, dive, depthToBar(dive, stoplevel), true);
    updateRegression(ds, dive);
    if (decoAllowedDepth(tolerance, surfacePressure, dive, true) > stoplevel) return false;
  }
  let depth = from;
  while (depth > stoplevel) {
    const delta = Math.min(ascentVelocity(depth, avgDepth, bottomTime) * BASE_TIMESTEP, depth);
    const pressure = depthToBar(dive, depth);
    addSegment(ds, pressure, gasmix, BASE_TIMESTEP, po2, divemode, prefs.decosac, true);
    const tolerance = tissueToleranceCalc(ds, dive, pressure, true);
    if (vpmb) updateRegression(ds, dive);
    if (decoAllowedDepth(tolerance, surfacePressure, dive, true) > depth - delta) return false;
    depth -= delta;
  }
  return true;
}

/** True also where this cannot be said, because the size or the start pressure is missing. */
function enoughGas(dive: Dive, cylinderId: number): boolean {
  const cyl = dive.cylinders[cylinderId];
  if (!cyl) return false;
  if (!cyl.start || !cyl.size) return true;
  return ((cyl.end - prefs.reserveGas) / 1000.0) * cyl.size > cyl.decoGasUsed;
}

/**
 * A binary search for the time when the ascent to `targetDepth` is clear. The result is later
 * than `clock`, and a multiple of `stepsize`. `firstLeap` guesses how long it takes, which
 * may be too short, so the search tests its upper limit and not the middle.
 */
function waitUntil(
  ds: DecoState,
  dive: Dive,
  clock: number,
  firstLeap: number,
  stepsize: number,
  depth: number,
  targetDepth: number,
  leg: Leg,
): number {
  let min = clock;
  let leap = firstLeap;
  for (;;) {
    // When a deco stop exceeds two days, there is something wrong.
    if (min - clock >= 48 * HOUR) return clock + 50 * HOUR;
    const upper = min + leap + stepsize - 1 - ((min + leap - 1) % stepsize);
    if (!trialAscent(ds, upper - clock, depth, targetDepth, dive, leg)) {
      min = upper;
    } else if (upper - min <= stepsize) {
      return upper;
    } else {
      leap = idiv(leap, 2);
    }
  }
}

/** mm, over the waypoints that take time. */
function averageMaxDepth(plan: DivePlan): { avgDepth: number; maxDepth: number } {
  let integral = 0;
  let lastTime = 0;
  let lastDepth = 0;
  let maxDepth = 0;
  for (const dp of plan.dp) {
    if (!dp.time) continue;
    // 32 bits in the core, which overflow after about an hour and a half at 200 m.
    integral += idiv((dp.depth + lastDepth) * (dp.time - lastTime), 2);
    lastTime = dp.time;
    lastDepth = dp.depth;
    if (dp.depth > maxDepth) maxDepth = dp.depth;
  }
  return lastTime ? { avgDepth: idiv(integral, lastTime), maxDepth } : { avgDepth: 0, maxDepth: 0 };
}

const mixOf = (dive: Dive, cylinderid: number): GasMix => getCylinder(dive, cylinderid).gasmix;

/**
 * Completes the plan with the ascent, and makes `dive` the dive it describes. With a filled
 * cache the dives before it are not looked at again. `decostoptable` takes the stops.
 */
export function plan(
  ds: DecoState,
  diveplan: DivePlan,
  dive: Dive,
  dcNr: number,
  timestep: number,
  cache: DecoStateCache,
  isPlanner: boolean,
  showDisclaimer: boolean,
  decostoptable: DecoStop[] | null,
): PlannerError {
  const dc = getDc(dive, dcNr);
  setGf(diveplan.gflow, diveplan.gfhigh);
  setVpmbConservatism(diveplan.vpmbConservatism);
  if (diveplan.surfacePressure === 0) {
    diveplan.surfacePressure = dc.surfacePressure || dive.surfacePressure || ATM_MBAR;
  }

  clearDeco(ds, dive.surfacePressure / 1000.0, true);
  createDiveFromPlan(diveplan, dive, dc, isPlanner);

  // From the last waypoint entered on.
  const last = dc.samples.length - 1;
  const depth = dc.samples.depth.get(last);
  const po2 = dc.samples.setpoint.get(last);
  const bottomTime = dc.samples.time.get(last);
  const [divemode, currentCylinder, gas] = getDiveStatusAt(dive, dc, bottomTime);
  const { avgDepth, maxDepth } = averageMaxDepth(diveplan);

  // If all we wanted was the dive, just get us back to the surface. The last segment has the
  // ascent rate of fakeDc(): if you change it here, also change it there.
  if (!isPlanner) {
    const transition = lrint(depth / prefs.ascratelast6m);
    planAddSegment(diveplan, transition, 0, currentCylinder, po2, false, divemode);
    createDiveFromPlan(diveplan, dive, dc, isPlanner);
    return PlannerError.OK;
  }

  const ascent: Ascent = {
    ds,
    diveplan,
    dive,
    dc,
    timestep,
    cache,
    depth,
    po2,
    bottomTime,
    divemode,
    currentCylinder,
    gas,
    avgDepth,
    maxDepth,
    surfacePressure: diveplan.surfacePressure / 1000.0,
  };
  const error =
    prefDecoMode(true) === DecoMode.RECREATIONAL
      ? planRecreational(ascent, dcNr)
      : planDeco(ascent, dcNr, decostoptable);
  createDiveFromPlan(diveplan, dive, dc, isPlanner);
  addPlanToNotes(diveplan, dive, showDisclaimer, error);
  fixupDcDuration(dc);
  return error;
}

/** Where the entered part ends, and what it ends with. */
type Ascent = {
  ds: DecoState;
  diveplan: DivePlan;
  dive: Dive;
  dc: DiveComputer;
  timestep: number;
  cache: DecoStateCache;
  depth: number;
  po2: number;
  bottomTime: number;
  divemode: DiveMode;
  currentCylinder: number;
  gas: GasMix;
  avgDepth: number;
  maxDepth: number;
  /** bar */
  surfacePressure: number;
};

/** Loads the tissues for the start of the ascent. */
function startOfAscent(ascent: Ascent): void {
  const { ds, diveplan, dive, dc, cache, bottomTime } = ascent;
  diveplan.surfaceInterval = tissueAtEnd(ds, dive, dc, cache);
  nuclearRegeneration(ds, bottomTime);
  vpmbStartGradient(ds);
}

/** The gas errors, which the recreational mode reports too, unless it finds its own. */
function gasError(
  ascent: Ascent,
  dcNr: number,
  onLoop: boolean,
): GasList & { error: PlannerError } {
  const { diveplan, dive, depth, divemode } = ascent;
  const gases = analyzeGaslist(diveplan, dive, dcNr, depth, onLoop);
  let error: PlannerError = PlannerError.OK;
  if (gases.inappropriateUse) error = PlannerError.INAPPROPRIATE_GAS;
  if (
    divemode === DiveMode.CCR &&
    prefs.dobailout &&
    prefDecoMode(true) !== DecoMode.RECREATIONAL &&
    gases.ascentCylinder === -1
  ) {
    error = PlannerError.NO_SUITABLE_BAILOUT_GAS;
  }
  return { ...gases, error };
}

/**
 * Stays down for as long as a direct ascent is possible and the gas lasts. Where the entered
 * part already has a ceiling, the ascent goes through it for the diver to see, and the plan
 * is an error.
 */
function planRecreational(ascent: Ascent, dcNr: number): PlannerError {
  const { ds, diveplan, dive, timestep, po2, bottomTime, divemode, currentCylinder } = ascent;
  const { avgDepth, maxDepth, surfacePressure } = ascent;
  let { depth } = ascent;
  let error = gasError(ascent, dcNr, divemode === DiveMode.CCR).error;
  startOfAscent(ascent);

  let clock = bottomTime;
  let previousPointTime = bottomTime;
  const waypoint = (at: number, entered: boolean): void => {
    const duration = clock - previousPointTime;
    planAddSegment(diveplan, duration, at, currentCylinder, po2, entered, divemode);
    previousPointTime = clock;
  };

  let safetyStop = prefs.safetystop && maxDepth >= 10000;
  trackAscentGas(depth, dive, currentCylinder, avgDepth, bottomTime, safetyStop, divemode);

  const cylinder = getCylinder(dive, currentCylinder);
  const gasmix = mixOf(dive, currentCylinder);
  const leg: Leg = { avgDepth, bottomTime, gasmix, po2, surfacePressure, divemode };
  const canAscend = (): boolean => trialAscent(ds, 0, depth, 0, dive, leg);
  const stay = (seconds: number): void => {
    updateCylinderPressure(dive, depth, depth, seconds, prefs.bottomsac, cylinder, false, divemode);
    clock += seconds;
  };
  if (canAscend()) {
    const pressure = depthToBar(dive, depth);
    do {
      addSegment(ds, pressure, gasmix, timestep, po2, divemode, prefs.bottomsac, true);
      stay(timestep);
    } while (canAscend() && enoughGas(dive, currentCylinder) && clock < 6 * HOUR);
    // That was one step too many. The tissues keep it: nobody looks at the ceiling of the
    // ascent of a recreational dive.
    stay(-timestep);
    waypoint(depth, true);
  } else {
    error = PlannerError.RECREATIONAL_EXCEEDS_NDL;
  }

  let lastAscendRate = ascentVelocity(ascent.depth, avgDepth, bottomTime);
  do {
    const rate = ascentVelocity(depth, avgDepth, bottomTime);
    if (rate !== lastAscendRate) {
      waypoint(depth, false);
      lastAscendRate = rate;
    }
    const delta = Math.min(rate * BASE_TIMESTEP, depth);
    clock += BASE_TIMESTEP;
    depth -= delta;
    if (depth <= SAFETY_STOP_DEPTH && depth >= SAFETY_STOP_DEPTH - delta && safetyStop) {
      waypoint(SAFETY_STOP_DEPTH, false);
      clock += SAFETY_STOP_DURATION;
      waypoint(SAFETY_STOP_DEPTH, false);
      safetyStop = false;
    }
  } while (depth > 0);
  waypoint(0, false);
  return error;
}

/** Before the first round of the critical volume algorithm. */
const NO_DECO_TIME = 10000000;

/** Ascends with stops, by VPM-B or Buehlmann. */
function planDeco(ascent: Ascent, dcNr: number, decostoptable: DecoStop[] | null): PlannerError {
  const { ds, diveplan, dive, dc, timestep, cache, avgDepth, surfacePressure } = ascent;
  let { bottomTime, divemode, po2, currentCylinder } = ascent;
  const bottomDepth = ascent.depth;
  const bailout = prefs.dobailout;

  const gases = gasError(ascent, dcNr, divemode === DiveMode.CCR && !bailout);
  const { gaschanges, ascentCylinder } = gases;
  let { error } = gases;
  let breakCylinder = -1;
  if (prefs.doo2breaks) {
    breakCylinder =
      ascentCylinder !== -1 && getO2(mixOf(dive, ascentCylinder)) <= 320 ? ascentCylinder : 0;
  }

  // Stop levels are the depths of gas changes or potential deco stops. bottomStopidx is that
  // of the first one at or above the bottom.
  const levels = decoStopLevels();
  let count = levels.findIndex((level) => level > bottomDepth);
  if (count < 0) count = levels.length;
  count = Math.max(count, 1);
  const stoplevels = sortStops(levels, count, gaschanges);
  const bottomStopidx = count - 1 + gaschanges.length;

  startOfAscent(ascent);

  let bottomGas = ascent.gas;
  if (ascentCylinder !== -1 && ascentCylinder !== currentCylinder) {
    currentCylinder = ascentCylinder;
    bottomGas = mixOf(dive, currentCylinder);
  }

  tissueAtEnd(ds, dive, dc, cache);
  if (isRebreatherMode(divemode) && bailout) {
    divemode = DiveMode.OC;
    po2 = 0;
    const duration = Math.max(prefs.minSwitchDuration, 60 * prefs.problemsolvingtime);
    const pressure = depthToBar(dive, bottomDepth);
    const mix = mixOf(dive, currentCylinder);
    addSegment(ds, pressure, mix, duration, po2, divemode, prefs.bottomsac, true);
    planAddSegment(diveplan, duration, bottomDepth, currentCylinder, po2, false, divemode);
    bottomTime += duration;
  }

  let previousDecoTime = 100000000;
  ds.decoTime = NO_DECO_TIME;
  const bottomCache = new DecoStateCache();
  bottomCache.cache(ds);

  // What the ascent changes, set anew by every round.
  let depth: number;
  let clock = bottomTime;
  let previousPointTime = bottomTime;
  let firstStopDepth = 0;
  let isFinalPlan: boolean;

  // Kept from round to round, as in the core.
  let laststoptime = timestep;
  let lastSegmentMinSwitch = false;
  let pendingGaschange = false;
  let o2breaking = false;
  let o2breakNext = false;
  let breakfromCylinder = 0;

  const legNow = (): Leg => ({
    avgDepth,
    bottomTime,
    gasmix: mixOf(dive, currentCylinder),
    po2,
    surfacePressure,
    divemode,
  });
  const load = (cylinderid: number, seconds: number): void => {
    const pressure = depthToBar(dive, depth);
    const mix = mixOf(dive, cylinderid);
    addSegment(ds, pressure, mix, seconds, po2, divemode, prefs.decosac, true);
  };
  /** Only the last round writes the plan. */
  const waypoint = (seconds: number): void => {
    if (isFinalPlan) {
      planAddSegment(diveplan, seconds, depth, currentCylinder, po2, false, divemode);
    }
  };
  const waypointNow = (): void => {
    waypoint(clock - previousPointTime);
    previousPointTime = clock;
  };
  /** Takes the minimum time a switch takes, unless it is to oxygen. */
  const switchTo = (cylinderid: number): void => {
    currentCylinder = cylinderid;
    if (divemode === DiveMode.CCR) po2 = setpointChange(dive, currentCylinder);
    if (!lastSegmentMinSwitch && getO2(mixOf(dive, currentCylinder)) !== 1000) {
      load(currentCylinder, prefs.minSwitchDuration);
      clock += prefs.minSwitchDuration;
      lastSegmentMinSwitch = true;
    }
  };

  // The critical volume algorithm of VPM-B repeats the ascent until the deco time converges.
  do {
    if (decostoptable) decostoptable.length = 0;
    isFinalPlan = prefDecoMode(true) === DecoMode.BUEHLMANN || previousDecoTime - ds.decoTime < 10;
    if (ds.decoTime !== NO_DECO_TIME) {
      vpmbNextGradient(ds, ds.decoTime, surfacePressure, true);
    }
    previousDecoTime = ds.decoTime;
    bottomCache.restore(ds, true);

    depth = bottomDepth;
    let gi = gaschanges.length - 1;
    let stopidx = bottomStopidx;
    clock = previousPointTime = bottomTime;
    let stopping = false;
    let decodive = false;
    firstStopDepth = 0;
    const tolerance = tissueToleranceCalc(ds, dive, depthToBar(dive, depth), true);
    const ceiling = decoAllowedDepth(tolerance, surfacePressure, dive, true);
    ds.firstCeilingPressure = Math.max(depthToMbar(dive, ceiling), ds.maxBottomCeilingPressure);

    let lastAscendRate = ascentVelocity(depth, avgDepth, bottomTime);
    // Always prefer the cylinder found for the ascent if it has the right mix.
    currentCylinder =
      ascentCylinder !== -1 && sameGasmix(bottomGas, mixOf(dive, ascentCylinder))
        ? ascentCylinder
        : findBestGasmixMatch(bottomGas, dive.cylinders);
    if (currentCylinder === -1) {
      reportError(`Can't find gas ${gasName(bottomGas)}`);
      currentCylinder = 0;
    }
    resetRegression(ds);

    while (error === PlannerError.OK) {
      // Ascend to the next stop.
      do {
        const rate = ascentVelocity(depth, avgDepth, bottomTime);
        if (rate !== lastAscendRate) {
          waypointNow();
          stopping = false;
          lastAscendRate = rate;
        }
        const next = Math.max(depth - rate * BASE_TIMESTEP, stoplevels[stopidx]);
        load(currentCylinder, BASE_TIMESTEP);
        lastSegmentMinSwitch = false;
        clock += BASE_TIMESTEP;
        depth = next;
        // For the gradient factors a VPM-B plan amounts to, see updateRegression().
        if (decodive) ds.plotDepth = depth;
      } while (depth > 0 && depth > stoplevels[stopidx]);

      if (depth <= 0) break; // at the surface

      if (gi >= 0 && stoplevels[stopidx] <= gaschanges[gi].depth) {
        // No change where the diver has chosen that cylinder already. A switch only at
        // required stops waits for one, but not with a hypoxic gas.
        if (currentCylinder !== gaschanges[gi].gasidx) {
          if (
            !prefs.switchAtReqStop ||
            !trialAscent(ds, 0, depth, stoplevels[stopidx - 1], dive, legNow()) ||
            getO2(mixOf(dive, currentCylinder)) < 160
          ) {
            waypointNow();
            stopping = true;
            switchTo(gaschanges[gi].gasidx);
          } else {
            pendingGaschange = true;
          }
        }
        gi -= 1;
      }
      stopidx -= 1;

      // Try the next level, and wait here for as long as the ceiling is in the way.
      for (;;) {
        if (trialAscent(ds, 0, depth, stoplevels[stopidx], dive, legNow())) {
          decostoptable?.push({ depth, time: 0 });
          break;
        }

        if (!decodive) {
          decodive = true;
          firstStopDepth = depth;
        }
        if (!stopping) {
          // The last segment was an ascent, which ends here.
          waypointNow();
          stopping = true;
        }
        if (pendingGaschange) {
          switchTo(gaschanges[gi + 1].gasidx);
          pendingGaschange = false;
        }

        const leap = laststoptime * 2 + 1;
        const level = stoplevels[stopidx];
        laststoptime = waitUntil(ds, dive, clock, leap, timestep, depth, level, legNow()) - clock;
        if (laststoptime >= 48 * HOUR && depth >= 6000 && !o2breaking) {
          error = PlannerError.TIMEOUT;
          break;
        }

        o2breaking = false;
        const stopCylinder = currentCylinder;
        if (prefs.doo2breaks) {
          // At most 12 minutes of oxygen, then 6 minutes of back gas. The interval starts
          // anew with every stop.
          const onOxygen = getO2(mixOf(dive, currentCylinder)) === 1000;
          const limit = onOxygen ? BACKGAS_BREAK_O2_DURATION : BACKGAS_BREAK_DURATION;
          if ((onOxygen || o2breakNext) && laststoptime >= limit) {
            laststoptime = limit;
            o2breaking = true;
            o2breakNext = onOxygen;
            if (onOxygen) breakfromCylinder = currentCylinder;
            waypoint(laststoptime);
            previousPointTime = clock + laststoptime;
            currentCylinder = onOxygen ? breakCylinder : breakfromCylinder;
          }
        }
        load(stopCylinder, laststoptime);
        lastSegmentMinSwitch = false;
        decostoptable?.push({ depth, time: laststoptime });
        clock += laststoptime;
        if (!o2breaking) break;
      }
      if (stopping) {
        waypointNow();
        stopping = false;
      }
    }
    // The deco time assumes the same final ascent of 20 s, which is 3 m at 9 m/min.
    // Otherwise a slower rate could make the final ascent start later.
    const lastStop = mOrFt(3, 10) * (prefs.lastStop ? 2 : 1);
    ds.decoTime = clock - bottomTime - idiv(lastStop, lastAscendRate) + 20;
  } while (!isFinalPlan && error === PlannerError.OK);

  const ascentTime = clock - previousPointTime;
  planAddSegment(diveplan, ascentTime, 0, currentCylinder, po2, false, divemode);
  if (prefDecoMode(true) === DecoMode.VPMB) {
    diveplan.effGfhigh = lrint(100.0 * regressionb(ds));
    diveplan.effGflow = lrint(100.0 * (regressiona(ds) * firstStopDepth + regressionb(ds)));
  }
  if (prefs.surfaceSegment !== 0) {
    // On air at the surface: the cylinder past the last one stands for it (getCylinder).
    const air = dive.cylinders.length;
    planAddSegment(diveplan, prefs.surfaceSegment, 0, air, 0, false, DiveMode.OC);
  }
  return error;
}

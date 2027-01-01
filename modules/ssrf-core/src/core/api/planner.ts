// AI-generated (Claude)
// Port of bindings/planner.cpp: the dive planner and the gas calculator, around the core's
// plan() and notes.
//
// What is here and not in core/planner.ts is what the desktop keeps in
// qt-models/diveplannermodel.cpp: cylinders and segments become a DivePlan (calculatePlan),
// the plan variations (computeVariations), and the planned dive goes into the log.
//
// A call plans with the default preferences plus its arguments, and with nothing of what the
// app has set otherwise. The gradient factors stay as the last plan left them: whoever reads
// them sets them first (applyGradientFactors).

import type {
  GasInfo,
  PlannedCylinder,
  PlannerOptions,
  PlannerSurface,
  PlanResult,
  PlanWaypoint,
  SavePlanResult,
} from '../../SsrfCore.types';
import { DecoState, DecoStateCache } from '../deco';
import { bestHe, bestO2, cloneDive, depthToMbarf, gasMod, mbarToDepth } from '../dive';
import { makePlannerDc } from '../divecomputer';
import { compDives, fixupDive, getDiveNrAtIdx, registerDive } from '../divelist';
import { defaultTankInfoTable, extractTankInfo, gasVolume, resetCylinders } from '../equipment';
import { fail } from '../errors';
import { pad2 } from '../format';
import { DiveMode, getHe, getN2, getO2, sanitizeGasmix, type GasMix } from '../gas';
import { Cylinder, CylinderUse, Dive, state } from '../model';
import { idiv, lowerBound, lrint } from '../numeric';
import {
  cloneDivePlan,
  DiveDataPoint,
  DivePlan,
  plan,
  planAddSegment,
  PlannerError,
  type DecoStop,
} from '../planner';
import { ascentStartPressure, getPlannerDisclaimerFormatted, VARIATIONS } from '../plannernotes';
import { DecoMode, defaultPrefs, LengthUnit, prefDecoMode, prefs, withPrefs } from '../prefs';
import { createPlotInfoNew } from '../profile';
import {
  altitudeToPressure,
  ATM_MBAR,
  FRESHWATER_SALINITY,
  ftLiteral,
  O2_IN_AIR,
  pressureToAltitude,
  SEAWATER_SALINITY,
} from '../units';
import {
  getBool,
  getInt,
  getString,
  getWhen,
  has,
  isObject,
  requireArray,
  requireInt,
  type Args,
} from './args';
import type { EditStep } from './edit-step';
import { diveToJson, plotInfoToJson, unitsFromJson } from './marshal';

// What is refused. The screens stay inside of it, so a refusal is a programming error. The
// limits of depth and time bound how long a plan can take.
const MIN_DEPTH_MM = 1000;
const MAX_DEPTH_MM = 300000;
const MAX_ENTERED_SEC = 12 * 3600;
/** The desktop's range. */
const MIN_SURFACE_MBAR = 689;
const MAX_SURFACE_MBAR = 1100;
const MIN_SETPOINT_MBAR = 160;

/** Every setting of the desktop's planner, in the core's units. */
function applyPlannerPrefs(args: Args): void {
  // The notes are in these units, and plan() stops every 3 m or every 10 ft.
  if (has(args, 'units')) prefs.units = unitsFromJson(args.units, prefs.units);
  prefs.plannerDecoMode = getInt(
    args,
    'decoMode',
    DecoMode.BUEHLMANN,
    DecoMode.BUEHLMANN,
    DecoMode.VPMB,
  );

  // mm per s. A rate of 0 would never reach the surface.
  prefs.ascrate75 = getInt(args, 'ascrate75', prefs.ascrate75, 1, 2000);
  prefs.ascrate50 = getInt(args, 'ascrate50', prefs.ascrate50, 1, 2000);
  prefs.ascratestops = getInt(args, 'ascratestops', prefs.ascratestops, 1, 2000);
  prefs.ascratelast6m = getInt(args, 'ascratelast6m', prefs.ascratelast6m, 1, 2000);
  prefs.descrate = getInt(args, 'descrate', prefs.descrate, 1, 2000);
  prefs.dropStoneMode = getBool(args, 'dropStone', prefs.dropStoneMode);

  prefs.lastStop = getBool(args, 'lastStop6m', prefs.lastStop);
  prefs.doo2breaks = getBool(args, 'o2Breaks', prefs.doo2breaks);
  prefs.switchAtReqStop = getBool(args, 'switchAtRequiredStop', prefs.switchAtReqStop);
  prefs.minSwitchDuration = getInt(args, 'minSwitchSec', prefs.minSwitchDuration, 0, 600);
  prefs.surfaceSegment = getInt(args, 'surfaceSegmentSec', prefs.surfaceSegment, 0, 3600);
  prefs.reserveGas = getInt(args, 'reserveGasMbar', prefs.reserveGas, 0, 300000);
  prefs.safetystop = getBool(args, 'safetyStop', prefs.safetystop);

  prefs.bottomsac = getInt(args, 'bottomSacMl', prefs.bottomsac, 100, 100000);
  prefs.decosac = getInt(args, 'decoSacMl', prefs.decosac, 100, 100000);
  prefs.sacfactor = getInt(args, 'sacFactor', prefs.sacfactor, 100, 990);
  prefs.problemsolvingtime = getInt(args, 'problemSolvingMin', prefs.problemsolvingtime, 0, 30);
  prefs.bottompo2 = getInt(args, 'bottomPo2Mbar', prefs.bottompo2, 100, 2500);
  prefs.decopo2 = getInt(args, 'decoPo2Mbar', prefs.decopo2, 100, 2500);
  prefs.defaultSetpoint = getInt(
    args,
    'defaultSetpointMbar',
    prefs.defaultSetpoint,
    MIN_SETPOINT_MBAR,
    2000,
  );
  prefs.bestmixend = getInt(args, 'bestMixEndMm', prefs.bestmixend, 1000, 100000);
  prefs.o2narcotic = getBool(args, 'o2Narcotic', prefs.o2narcotic);
  prefs.dobailout = getBool(args, 'doBailout', prefs.dobailout);

  prefs.displayRuntime = getBool(args, 'displayRuntime', prefs.displayRuntime);
  prefs.displayDuration = getBool(args, 'displayDuration', prefs.displayDuration);
  prefs.displayTransitions = getBool(args, 'displayTransitions', prefs.displayTransitions);
  prefs.verbatimPlan = getBool(args, 'verbatim', prefs.verbatimPlan);
  prefs.displayVariations = getBool(args, 'displayVariations', prefs.displayVariations);
  // The warning of counterdiffusion hangs on this, so a planner has it on.
  prefs.showIcd = getBool(args, 'showIcd', true);
}

/** Runs `work` with the preferences of a plan. */
const withPlannerPrefs = <T>(args: Args, work: () => T): T =>
  withPrefs(defaultPrefs(), () => {
    applyPlannerPrefs(args);
    return work();
  });

/** The mode of a segment, by the mode of the dive and the use of the cylinder. */
function localDivemode(diveMode: DiveMode, use: CylinderUse, selected: DiveMode): DiveMode {
  switch (diveMode) {
    case DiveMode.CCR:
      return use === CylinderUse.DILUENT ? DiveMode.CCR : DiveMode.OC;
    case DiveMode.PSCR:
      return selected === DiveMode.PSCR ? DiveMode.PSCR : DiveMode.OC;
    default:
      return DiveMode.OC;
  }
}

type BuiltPlan = {
  dive: Dive;
  plan: DivePlan;
  /** Which cylinder of the input each planned one is. */
  inputIndex: number[];
};

function cylinderFrom(given: unknown): Cylinder {
  const entry = isObject(given) ? given : {};
  const cylinder = new Cylinder();
  cylinder.description = getString(entry, 'description');
  cylinder.size = getInt(entry, 'sizeMl', 0, 0, 1000000);
  cylinder.workingpressure = getInt(entry, 'pressureMbar', 0, 0, 1000000);
  // Taken as given. 0 is the core's own air of 20.9%, which the screens send. The plans of the
  // core's tests are on 21.0%, which comes out different.
  const o2 = requireInt(entry, 'o2Permille', 0, 1000);
  const he = getInt(entry, 'hePermille', 0, 0, 990);
  if (o2 !== 0 && o2 < 10) fail("argument 'o2Permille' must be 0 for air, or at least 10");
  if (o2 + he > 1000) fail('a gas cannot hold more than 100% oxygen and helium');
  cylinder.gasmix = { o2, he };
  cylinder.cylinderUse = getInt(
    entry,
    'use',
    CylinderUse.OC_GAS,
    CylinderUse.OC_GAS,
    CylinderUse.TRAVEL_OC,
  );
  return cylinder;
}

/** Everything up to the call of plan(). */
function buildPlan(args: Args): BuiltPlan {
  const cylinders = requireArray(args, 'cylinders');
  const segments = requireArray(args, 'segments').map((given) => (isObject(given) ? given : {}));

  const diveMode: DiveMode = getInt(args, 'diveMode', DiveMode.OC, DiveMode.OC, DiveMode.PSCR);
  const salinity = getInt(
    args,
    'salinity',
    SEAWATER_SALINITY,
    FRESHWATER_SALINITY,
    SEAWATER_SALINITY,
  );
  const surfacePressure = getInt(
    args,
    'surfacePressureMbar',
    ATM_MBAR,
    MIN_SURFACE_MBAR,
    MAX_SURFACE_MBAR,
  );

  const dive = new Dive();
  const diveplan = new DivePlan();
  const dc = dive.dcs[0];
  makePlannerDc(dc);
  dive.when = diveplan.when = getWhen(args, 'when');
  dc.divemode = diveMode;

  // A dive starts on its first cylinder (createDiveFromPlan), so that of the first segment goes
  // to the front. Otherwise the plan would switch the gas one second into the dive.
  const cylinderOf = (segment: Args): number =>
    requireInt(segment, 'cylinder', 0, cylinders.length - 1);
  const first = cylinderOf(segments[0]);
  const inputIndex = [first, ...cylinders.keys()].filter((input, i) => i === 0 || input !== first);
  dive.cylinders = inputIndex.map((input) => cylinderFrom(cylinders[input]));

  // Before resetCylinders(): altitude and fresh water have switch depths of their own.
  diveplan.surfacePressure = dive.surfacePressure = dc.surfacePressure = surfacePressure;
  diveplan.salinity = dc.salinity = salinity;
  resetCylinders(dive, true);

  dive.cylinders.forEach((cylinder, i) => {
    if (cylinder.depth && cylinder.cylinderUse === CylinderUse.OC_GAS) {
      diveplan.dp.push(new DiveDataPoint(0, cylinder.depth, i));
    }
  });

  let entered = 0;
  segments.forEach((segment, i) => {
    const depth = requireInt(segment, 'depthMm', MIN_DEPTH_MM, MAX_DEPTH_MM);
    let duration = requireInt(segment, 'durationSec', 1, MAX_ENTERED_SEC);
    const cylinder = inputIndex.indexOf(cylinderOf(segment));
    const selected = getInt(segment, 'diveMode', diveMode, DiveMode.OC, DiveMode.PSCR);
    const mode = localDivemode(diveMode, dive.cylinders[cylinder].cylinderUse, selected);
    // Only a closed loop has a setpoint. createDiveFromPlan() takes one as the sign of a leg
    // that uses nothing of the cylinders.
    const setpoint =
      mode === DiveMode.CCR
        ? Math.max(
            getInt(segment, 'setpointMbar', prefs.defaultSetpoint, 0, 2000),
            MIN_SETPOINT_MBAR,
          )
        : 0;

    entered += duration;
    if (entered > MAX_ENTERED_SEC) fail('the planned segments add up to more than 12 hours');

    if (i === 0 && prefs.dropStoneMode) {
      // Out of the first segment: its time is the one on the clock when it ends.
      const descent = idiv(depth, prefs.descrate);
      if (duration < descent) fail('the first segment is shorter than the descent to its depth');
      planAddSegment(diveplan, descent, depth, cylinder, setpoint, true, mode);
      duration -= descent;
    }
    if (duration > 0) planAddSegment(diveplan, duration, depth, cylinder, setpoint, true, mode);
  });

  diveplan.gflow = getInt(args, 'gfLow', 30, 1, 150);
  diveplan.gfhigh = getInt(args, 'gfHigh', 75, 1, 150);
  if (diveplan.gflow > diveplan.gfhigh) fail("argument 'gfLow' must not be above 'gfHigh'");
  diveplan.vpmbConservatism = getInt(args, 'vpmbConservatism', 0, 0, 4);
  diveplan.bottomsac = prefs.bottomsac;
  diveplan.decosac = prefs.decosac;
  return { dive, plan: diveplan, inputIndex };
}

// --- Variations --------------------------------------------------------------------

/** s, averaged between less and more. */
function analyzeVariations(min: DecoStop[], mid: DecoStop[], max: DecoStop[]): number {
  const sum = (stops: DecoStop[]): number => stops.reduce((total, stop) => total + stop.time, 0);
  const midsum = sum(mid);
  return idiv(midsum - sum(min) + (sum(max) - midsum), 2);
}

const signedMinutes = (seconds: number): string => {
  const size = Math.abs(seconds);
  return `${seconds >= 0 ? '+' : '-'} ${idiv(size, 60)}:${pad2(size % 60)}`;
};

/**
 * How the stop times move with one unit of depth and with one minute of bottom time. `original`
 * is the plan before plan() added its stops, and `planned` and `ds` are what came out of it.
 */
function computeVariations(planned: Dive, original: DivePlan, ds: DecoState): string {
  if (original.dp.length < 2) return '';
  const dive = cloneDive(planned);
  const cache = new DecoStateCache();
  const isMetric = prefs.units.length === LengthUnit.METERS;

  const run = (depthChange: number, timeChange: number): DecoStop[] => {
    const variation = cloneDivePlan(original);
    for (const dp of variation.dp.slice(-2)) dp.depth += depthChange;
    variation.dp[variation.dp.length - 1].time += timeChange;
    const stops: DecoStop[] = [];
    plan(ds.clone(), variation, dive, 0, 1, cache, true, false, stops);
    return stops;
  };
  const delta = isMetric ? 1000 : ftLiteral(1);
  const base = run(0, 0);
  const byDepth = analyzeVariations(run(-delta, 0), base, run(delta, 0));
  const byTime = analyzeVariations(run(0, -60), base, run(0, 60));
  return (
    `, Stop times: ${signedMinutes(byDepth)} /${isMetric ? 'm' : 'ft'} ` +
    `${signedMinutes(byTime)} /min`
  );
}

// --- The plan ----------------------------------------------------------------------

type PlannedDive = BuiltPlan & { ds: DecoState; error: PlannerError };

/** The plan, its variations, and the notes they end up in. */
function runPlan(args: Args, showDisclaimer: boolean): PlannedDive {
  const built = buildPlan(args);
  const { dive } = built;
  const ds = new DecoState();
  const original = cloneDivePlan(built.plan);
  const cache = new DecoStateCache();
  const error = plan(ds, built.plan, dive, 0, 60, cache, true, showDisclaimer, null);

  // A recreational plan has no stops to vary.
  if (
    prefs.displayVariations &&
    prefDecoMode(true) !== DecoMode.RECREATIONAL &&
    error === PlannerError.OK
  ) {
    dive.notes = dive.notes.replace(VARIATIONS, computeVariations(dive, original, ds));
  }
  return { ...built, ds, error };
}

function plannedCylinders(built: BuiltPlan): PlannedCylinder[] {
  return built.dive.cylinders.map((cylinder, i) => {
    // Only the last bottom gas has a minimum, which addPlanToNotes() left on its waypoint.
    let minimumGas = 0;
    for (const dp of built.plan.dp) {
      if (dp.cylinderid === i && dp.minimumGas) minimumGas = dp.minimumGas;
    }
    return {
      inputIndex: built.inputIndex[i],
      ascentStartMbar: cylinder.size ? lrint(ascentStartPressure(cylinder)) : cylinder.end,
      description: cylinder.description,
      o2Permille: getO2(cylinder.gasmix),
      hePermille: getHe(cylinder.gasmix),
      use: cylinder.cylinderUse as number,
      sizeMl: cylinder.size,
      switchDepthMm: cylinder.depth,
      startMbar: cylinder.start,
      endMbar: cylinder.end,
      gasUsedMl: cylinder.gasUsed,
      decoGasUsedMl: cylinder.decoGasUsed,
      // By the same real-gas formula as the volume used.
      gasCarriedMl: cylinder.size ? gasVolume(cylinder, cylinder.start) : 0,
      minimumGasMbar: minimumGas,
    };
  });
}

const toWaypoint = (dp: DiveDataPoint): PlanWaypoint => ({
  timeSec: dp.time,
  depthMm: dp.depth,
  cylinder: dp.cylinderid,
  setpointMbar: dp.setpoint,
  entered: dp.entered,
  diveMode: dp.divemode as number,
});

/** Plans, and leaves the log alone. */
export function planDive(args: Args): PlanResult {
  return withPlannerPrefs(args, () => {
    const planned = runPlan(args, false);
    const { dive, plan: diveplan, ds, error } = planned;
    // The others only offer a gas.
    const points = diveplan.dp.filter((dp) => dp.time !== 0);
    const result = {
      // With any error but this one, plan() has no ascent and only the notes mean anything.
      error,
      notes: dive.notes,
      runtimeSec: dive.dcs[0].duration,
      maxDepthMm: points.reduce((max, dp) => Math.max(max, dp.depth), 0),
      bottomTimeSec: points.reduce((max, dp) => (dp.entered ? Math.max(max, dp.time) : max), 0),
      cns: dive.cns,
      otu: dive.otu,
      surfaceIntervalSec: diveplan.surfaceInterval,
      effectiveGfLow: diveplan.effGflow,
      effectiveGfHigh: diveplan.effGfhigh,
      disclaimer: getPlannerDisclaimerFormatted(),
      waypoints: points.map(toWaypoint),
      cylinders: plannedCylinders(planned),
    };
    if (error !== PlannerError.OK && error !== PlannerError.RECREATIONAL_EXCEEDS_NDL) {
      return { ...result, waypointAboveCeiling: false, profile: null, dive: null };
    }
    // Only now: it may change the volumes, which were read above.
    fixupDive(state.log.dives, dive);
    const pi = createPlotInfoNew(dive, dive.dcs[0], ds);
    return {
      ...result,
      waypointAboveCeiling: pi.waypointAboveCeiling,
      profile: plotInfoToJson(pi),
      dive: diveToJson(dive),
    };
  });
}

/**
 * Adds the plan to the log as a planned dive. It is planned again here, with the disclaimer in
 * the notes, so that what is saved is neither stale nor without the warning.
 */
export function savePlan(args: Args, step: EditStep): SavePlanResult {
  return withPlannerPrefs(args, () => {
    const { dive, error } = runPlan(args, true);
    if (error !== PlannerError.OK) fail(`this plan cannot be saved: ${error}`);

    const { dives } = state.log;
    dive.maxdepth = 0;
    dive.dcs[0].maxdepth = 0;
    fixupDive(dives, dive);
    dive.selected = false;
    dive.number = getDiveNrAtIdx(
      dives,
      lowerBound(dives, (other) => compDives(other, dive)),
    );
    step.changesNoDive();
    registerDive(dives, dive);
    return { id: dive.id, dives: dives.length };
  });
}

// --- Calculators -------------------------------------------------------------------

/** A gas that is to be looked at. Air is given as 20.9 or 21%, not as 0. */
function mixFrom(args: Args): GasMix {
  const o2 = requireInt(args, 'o2Permille', 10, 1000);
  const he = getInt(args, 'hePermille', 0, 0, 990);
  if (o2 + he > 1000) fail('a gas cannot hold more than 100% oxygen and helium');
  return sanitizeGasmix({ o2, he });
}

/** What the desktop's calculateGasInfo returns, at the same steps of pO2. */
export function gasInfo(args: Args): GasInfo {
  return withPrefs(defaultPrefs(), () => {
    const mix = mixFrom(args);
    const o2Narcotic = getBool(args, 'o2Narcotic', true);
    prefs.o2narcotic = o2Narcotic;

    const dive = new Dive();
    const dc = dive.dcs[0];
    makePlannerDc(dc);
    dive.surfacePressure = dc.surfacePressure = getInt(
      args,
      'surfacePressureMbar',
      ATM_MBAR,
      MIN_SURFACE_MBAR,
      MAX_SURFACE_MBAR,
    );
    dc.salinity = getInt(
      args,
      'salinity',
      SEAWATER_SALINITY,
      FRESHWATER_SALINITY,
      SEAWATER_SALINITY,
    );

    const rows: GasInfo['rows'] = [];
    for (let mbar = 1000; mbar <= 2000; mbar += 100) {
      const mod = Math.max(0, gasMod(dive, mix, mbar, 1));
      const ambient = depthToMbarf(dive, mod);
      // The formulas of the profile (calculateGasInformation), so that the two agree.
      const equivalent = o2Narcotic
        ? (ambient * (1000 - getHe(mix))) / 1000.0
        : (ambient * getN2(mix)) / (1000 - O2_IN_AIR);
      const narcoticDepthMm = Math.max(0, mbarToDepth(dive, lrint(equivalent)));
      rows.push({ po2Mbar: mbar, modMm: mod, narcoticDepthMm });
    }
    const info: GasInfo = {
      o2Narcotic,
      rows,
      // Above it this gas has less than 0.16 bar of oxygen. 0 if it can be breathed at the surface.
      minDepthMm: Math.max(0, gasMod(dive, mix, 160, 1)),
    };

    const best = args.bestMix;
    if (isObject(best)) {
      const depth = requireInt(best, 'depthMm', MIN_DEPTH_MM, MAX_DEPTH_MM);
      prefs.bottompo2 = getInt(best, 'bottomPo2Mbar', prefs.bottompo2, 100, 2500);
      prefs.bestmixend = getInt(best, 'bestMixEndMm', prefs.bestmixend, 1000, 100000);
      const o2 = bestO2(dive, depth, true);
      // bestHe() does not look at the oxygen when that is narcotic, so at great depth the sum
      // could pass 100%.
      const he = Math.min(bestHe(dive, depth, o2Narcotic, o2), 1000 - o2);
      info.best = { o2Permille: o2, hePermille: he };
    }
    return info;
  });
}

/** What the planner offers before anything was entered: the core's cylinders. */
export const plannerOptions = (): PlannerOptions => ({
  tanks: defaultTankInfoTable().map((info) => {
    const { size, workingpressure } = extractTankInfo(info);
    return { name: info.name, sizeMl: size, workingPressureMbar: workingpressure };
  }),
});

/**
 * Altitude to surface pressure or back, whichever was given, and never below sea level. Not cut
 * to the range of the planner: the surface gradient factor goes higher.
 */
export function plannerSurface(args: Args): PlannerSurface {
  const pressure = has(args, 'altitudeMm')
    ? altitudeToPressure(requireInt(args, 'altitudeMm', 0, 10000000))
    : requireInt(args, 'surfacePressureMbar', 1, 2000);
  return {
    surfacePressureMbar: pressure,
    altitudeMm: Math.max(0, pressureToAltitude(pressure)),
  };
}

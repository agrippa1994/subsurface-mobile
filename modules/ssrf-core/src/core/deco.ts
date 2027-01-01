// AI-generated (Claude)
// Port of core/deco.{h,cpp}: Buehlmann ZHL-16C with gradient factors, and VPM-B. Pressures
// are in bar unless a name says otherwise, depths in mm, times in seconds.
//
// The profile runs addSegment() for every second of a dive and of the dives before it, so
// what is called from there allocates nothing and reads every array through a local.

import { depthToBar, getSurfacePressure, relMbarToDepth } from './dive';
import { reportError } from './errors';
import { DiveMode, fillPressures, getN2, type GasMix } from './gas';
import type { Dive } from './model';
import { lrint } from './numeric';
import { DecoMode, prefDecoMode } from './prefs';
import { N2_IN_AIR } from './units';

export const TISSUES = 16;

/** Every array of a DecoState, one after the other in one block. */
const ARRAYS = 15;

export class DecoState {
  /** All tissues' values in one block, so that a copy of the state is one copy. */
  private readonly block = new Float64Array(ARRAYS * TISSUES);

  readonly tissueN2Sat = this.part(0);
  readonly tissueHeSat = this.part(1);
  readonly toleratedByTissue = this.part(2);
  readonly tissueInertgasSaturation = this.part(3);
  readonly buehlmannInertgasA = this.part(4);
  readonly buehlmannInertgasB = this.part(5);
  readonly maxN2CrushingPressure = this.part(6);
  readonly maxHeCrushingPressure = this.part(7);
  /** Total inert gas tension in the t* moment. */
  readonly crushingOnsetTension = this.part(8);
  readonly n2RegenRadius = this.part(9);
  readonly heRegenRadius = this.part(10);
  readonly bottomN2Gradient = this.part(11);
  readonly bottomHeGradient = this.part(12);
  readonly initialN2Gradient = this.part(13);
  readonly initialHeGradient = this.part(14);

  /** At the last moment we were descending. */
  maxAmbientPressure = 0;
  /** mbar */
  firstCeilingPressure = 0;
  /** mbar */
  maxBottomCeilingPressure = 0;
  ciPointingToGuidingTissue = 0;
  gfLowPressureThisDive = 0;
  /** s */
  decoTime = 0;
  icdWarning = false;
  sum1 = 0;
  sumx = 0;
  sumxx = 0;
  sumy = 0;
  sumxy = 0;
  /** mm */
  plotDepth = 0;

  private part(index: number): Float64Array {
    return this.block.subarray(index * TISSUES, (index + 1) * TISSUES);
  }

  /** `*target = *this` */
  copyInto(target: DecoState): void {
    target.block.set(this.block);
    target.maxAmbientPressure = this.maxAmbientPressure;
    target.firstCeilingPressure = this.firstCeilingPressure;
    target.maxBottomCeilingPressure = this.maxBottomCeilingPressure;
    target.ciPointingToGuidingTissue = this.ciPointingToGuidingTissue;
    target.gfLowPressureThisDive = this.gfLowPressureThisDive;
    target.decoTime = this.decoTime;
    target.icdWarning = this.icdWarning;
    target.sum1 = this.sum1;
    target.sumx = this.sumx;
    target.sumxx = this.sumxx;
    target.sumy = this.sumy;
    target.sumxy = this.sumxy;
    target.plotDepth = this.plotDepth;
  }

  clone(): DecoState {
    const copy = new DecoState();
    this.copyInto(copy);
    return copy;
  }
}

/** A never changed state, to start over from. */
const PRISTINE = new DecoState();

export class DecoStateCache {
  private data: DecoState | undefined;

  /** Whether there is a state in it. */
  get filled(): boolean {
    return this.data !== undefined;
  }

  cache(source: DecoState): void {
    this.data ??= new DecoState();
    source.copyInto(this.data);
  }

  /** What `keepVpmbState` keeps of the target goes into the cache as well. */
  restore(target: DecoState, keepVpmbState: boolean): void {
    const data = this.data;
    if (!data) return;
    if (keepVpmbState) {
      data.bottomN2Gradient.set(target.bottomN2Gradient);
      data.bottomHeGradient.set(target.bottomHeGradient);
      data.initialN2Gradient.set(target.initialN2Gradient);
      data.initialHeGradient.set(target.initialHeGradient);
      data.firstCeilingPressure = target.firstCeilingPressure;
      data.maxBottomCeilingPressure = target.maxBottomCeilingPressure;
    }
    data.copyInto(target);
  }
}

// --- Constants -------------------------------------------------------------------

/** How far below the surface the low gradient factor is anchored at least. */
const GF_LOW_POSITION_MIN = 1.0;

/** Nucleons' surface tension constant (N / bar = m2). */
const SURFACE_TENSION_GAMMA = 0.18137175;
/** N / bar = m2 */
const SKIN_COMPRESSION_GAMMA_C = 2.6040525;
/** microns */
const CRIT_RADIUS_N2 = 0.55;
const CRIT_RADIUS_HE = 0.45;
/** Corresponds to the critical gas volume (bar * min). */
const CRIT_VOLUME_LAMBDA = 199.58;
/** After which bubbles become impermeable. */
const GRADIENT_OF_IMPERM = 8.30865;
/** Minutes a bubble needs to regenerate to its start radius. */
const REGENERATION_TIME = 20160.0;
/** Always present in tissues. */
const OTHER_GASES_PRESSURE = 0.1359888;
const VPMB_CONSERVATISM_LEVELS = [1.0, 1.05, 1.12, 1.22, 1.35];

const N2_A = new Float64Array([
  1.1696, 1.0, 0.8618, 0.7562, 0.62, 0.5043, 0.441, 0.4, 0.375, 0.35, 0.3295, 0.3065, 0.2835, 0.261,
  0.248, 0.2327,
]);
const N2_B = new Float64Array([
  0.5578, 0.6514, 0.7222, 0.7825, 0.8126, 0.8434, 0.8693, 0.891, 0.9092, 0.9222, 0.9319, 0.9403,
  0.9477, 0.9544, 0.9602, 0.9653,
]);
/** minutes */
export const buehlmannN2THalflife: readonly number[] = [
  5.0, 8.0, 12.5, 18.5, 27.0, 38.3, 54.3, 77.0, 109.0, 146.0, 187.0, 239.0, 305.0, 390.0, 498.0,
  635.0,
];
const HE_A = new Float64Array([
  1.6189, 1.383, 1.1919, 1.0458, 0.922, 0.8205, 0.7305, 0.6502, 0.595, 0.5545, 0.5333, 0.5189,
  0.5181, 0.5176, 0.5172, 0.5119,
]);
const HE_B = new Float64Array([
  0.477, 0.5747, 0.6527, 0.7223, 0.7582, 0.7957, 0.8279, 0.8553, 0.8757, 0.8903, 0.8997, 0.9073,
  0.9122, 0.9171, 0.9217, 0.9267,
]);
/** minutes */
const buehlmannHeTHalflife: readonly number[] = [
  1.88, 3.02, 4.72, 6.99, 10.21, 14.48, 20.53, 29.11, 41.2, 55.19, 70.69, 90.34, 115.29, 147.42,
  188.24, 240.03,
];

/**
 * 1 - exp(-1 / (halflife * 60) * ln(2)). A table and not computed, because its last digits
 * are not those of exp(), which a second-by-second sum would show.
 */
const ONE_SECOND = new Float64Array([
  2.30782347297664e-3, 1.44301447809736e-3, 9.23769302935806e-4, 6.24261986779007e-4,
  4.2777710724673e-4, 3.01585140931371e-4, 2.12729727268379e-4, 1.50020603047807e-4,
  1.05980191127841e-4, 7.91232600646508e-5, 6.17759153688224e-5, 4.83354552742732e-5,
  3.78761777920511e-5, 2.96212356654113e-5, 2.31974277413727e-5, 1.81926738960225e-5,
  6.12608039419837e-3, 3.81800836683133e-3, 2.44456078654209e-3, 1.65134647076792e-3,
  1.13084424730725e-3, 7.97503165599123e-4, 5.62552521860549e-4, 3.96776399429366e-4,
  2.8036003666454e-4, 2.09299583354805e-4, 1.63410794820518e-4, 1.27869320250551e-4,
  1.0019840602804e-4, 7.83611475491108e-5, 6.13689891868496e-5, 4.81280465299827e-5,
]);

// The alveolar partial pressure of an inert gas is
//   (P_amb - P_H2O + (1 - Rq) / Rq * P_CO2) * f
// which these simplify to an effective water vapour pressure. Buehlmann ignores the CO2
// (Rq = 1.0), Schreiner, whom VPM-B follows, takes Rq = 0.8.
const WV_PRESSURE = 0.0627;
const WV_PRESSURE_SCHREINER = 0.0493;

const DECO_STOPS_MULTIPLIER_MM = 3000.0;
const NITROGEN_FRACTION = 0.79;

// --- Configuration ---------------------------------------------------------------

let gfHigh = 0.75;
let gfLow = 0.35;
let critRadiusN2 = 0;
let critRadiusHe = 0;

/** Percent. -1 leaves a factor as it is. */
export function setGf(gflow: number, gfhigh: number): void {
  if (gflow !== -1) gfLow = gflow / 100.0;
  if (gfhigh !== -1) gfHigh = gfhigh / 100.0;
}

/** 0 to 4 */
export function setVpmbConservatism(conservatism: number): void {
  const level = VPMB_CONSERVATISM_LEVELS[Math.min(Math.max(conservatism, 0), 4)];
  critRadiusN2 = CRIT_RADIUS_N2 * level;
  critRadiusHe = CRIT_RADIUS_HE * level;
}
setVpmbConservatism(3);

const isVpmb = (inPlanner: boolean): boolean => prefDecoMode(inPlanner) === DecoMode.VPMB;

const waterVapour = (inPlanner: boolean): number =>
  inPlanner && isVpmb(true) ? WV_PRESSURE_SCHREINER : WV_PRESSURE;

// --- Buehlmann -------------------------------------------------------------------

/** Maximum Buehlmann tissue gradient at the surface, in percent. Never below 0. */
export function surfaceGradientFactor(ds: DecoState, surfacePressureBar: number): number {
  let result = 0.0;
  for (let ci = 0; ci < TISSUES; ci += 1) {
    const surfaceMValue =
      ds.buehlmannInertgasA[ci] + surfacePressureBar / ds.buehlmannInertgasB[ci];
    const surfaceGf =
      (100.0 * (ds.tissueInertgasSaturation[ci] - surfacePressureBar)) /
      (surfaceMValue - surfacePressureBar);
    if (surfaceGf > result) result = surfaceGf;
  }
  return result;
}

const cube = (x: number): number => x * x * x;

/**
 * x^3 - B x - C == 0, by the trigonometric formula where the discriminant is negative (see
 * Wikipedia for details).
 */
function solveCubic2(B: number, C: number): number {
  const discriminant = 27 * C * C - 4 * cube(B);
  if (discriminant < 0.0) {
    return (
      2.0 *
      Math.sqrt(B / 3.0) *
      Math.cos(Math.acos((3.0 * C * Math.sqrt(3.0 / B)) / (2.0 * B)) / 3.0)
    );
  }
  const denominator = Math.pow(9 * C + Math.sqrt(3 * discriminant), 1 / 3.0);
  return (
    (Math.pow(2.0 / 3.0, 1.0 / 3.0) * B) / denominator + denominator / Math.pow(18.0, 1.0 / 3.0)
  );
}

/**
 * A simplified formula without radii: Boyle's law says that pV = (G + P_amb) / G^3 is
 * constant, which gives the new gradient G.
 */
function updateGradient(ds: DecoState, nextStopPressure: number, firstGradient: number): number {
  const B = cube(firstGradient) / (ds.firstCeilingPressure / 1000.0 + firstGradient);
  const C = nextStopPressure * B;
  const newGradient = solveCubic2(B, C);
  if (newGradient < 0.0) reportError('Negative gradient encountered!');
  return newGradient;
}

function vpmbToleratedAmbientPressure(
  ds: DecoState,
  referencePressure: number,
  ci: number,
): number {
  let n2Gradient = ds.bottomN2Gradient[ci];
  let heGradient = ds.bottomHeGradient[ci];
  if (ds.firstCeilingPressure && referencePressure < ds.firstCeilingPressure / 1000.0) {
    n2Gradient = updateGradient(ds, referencePressure, n2Gradient);
    heGradient = updateGradient(ds, referencePressure, heGradient);
  }
  const n2 = ds.tissueN2Sat[ci];
  const he = ds.tissueHeSat[ci];
  const totalGradient = (n2Gradient * n2 + heGradient * he) / (n2 + he);
  return n2 + he + OTHER_GASES_PRESSURE - totalGradient;
}

/** The lowest ambient pressure that the tissues tolerate. `pressure` is the one now. */
export function tissueToleranceCalc(
  ds: DecoState,
  dive: Dive,
  pressure: number,
  inPlanner: boolean,
): number {
  const n2Sat = ds.tissueN2Sat;
  const heSat = ds.tissueHeSat;
  const saturation = ds.tissueInertgasSaturation;
  const inertA = ds.buehlmannInertgasA;
  const inertB = ds.buehlmannInertgasB;
  for (let ci = 0; ci < TISSUES; ci += 1) {
    const n2 = n2Sat[ci];
    const he = heSat[ci];
    inertA[ci] = (N2_A[ci] * n2 + HE_A[ci] * he) / saturation[ci];
    inertB[ci] = (N2_B[ci] * n2 + HE_B[ci] * he) / saturation[ci];
  }
  if (isVpmb(inPlanner)) return vpmbToleranceCalc(ds, pressure);

  const tolerated = ds.toleratedByTissue;
  const surface = getSurfacePressure(dive) / 1000.0;
  const high = gfHigh;
  const low = gfLow;

  let gfLowPressure = ds.gfLowPressureThisDive;
  for (let ci = 0; ci < TISSUES; ci += 1) {
    const a = inertA[ci];
    const b = inertB[ci];
    const ceiling = (b * saturation[ci] - low * a * b) / ((1.0 - b) * low + b);
    if (ceiling > gfLowPressure) gfLowPressure = ceiling;
  }
  ds.gfLowPressureThisDive = gfLowPressure;

  let limit = 0.0;
  for (let ci = 0; ci < TISSUES; ci += 1) {
    const a = inertA[ci];
    const b = inertB[ci];
    let value = limit;
    if (
      (surface / b + a - surface) * high + surface <
      (gfLowPressure / b + a - gfLowPressure) * low + gfLowPressure
    ) {
      value =
        (-a * b * (high * gfLowPressure - low * surface) -
          (1.0 - b) * (high - low) * gfLowPressure * surface +
          b * (gfLowPressure - surface) * saturation[ci]) /
        (-a * b * (high - low) +
          (1.0 - b) * (low * gfLowPressure - high * surface) +
          b * (gfLowPressure - surface));
    }
    tolerated[ci] = value;
    if (value >= limit) {
      ds.ciPointingToGuidingTissue = ci;
      limit = value;
    }
  }
  return limit;
}

/**
 * The Boyle compensated gradient depends on the ambient pressure, which for the ceiling has
 * to be that of the ceiling. So this repeats until the two are within ten centimetres.
 */
function vpmbToleranceCalc(ds: DecoState, pressure: number): number {
  let limit = pressure;
  let reference: number;
  do {
    reference = limit;
    limit = 0.0;
    for (let ci = 0; ci < TISSUES; ci += 1) {
      const tolerated = vpmbToleratedAmbientPressure(ds, reference, ci);
      if (tolerated >= limit) {
        ds.ciPointingToGuidingTissue = ci;
        limit = tolerated;
      }
      ds.toleratedByTissue[ci] = tolerated;
    }
  } while (Math.abs(limit - reference) > 0.01);
  return limit;
}

/** By period. The planner asks for the same few lengths over and over. */
const factorTables = new Map<number, Float64Array>([[1, ONE_SECOND]]);
const MAX_FACTOR_TABLES = 1024;
let lastPeriod = 1;
let lastFactors: Float64Array = ONE_SECOND;

/** How far the tissues close in on the inspired pressure within a period: N2, then He. */
function factors(periodInSeconds: number): Float64Array {
  if (periodInSeconds === lastPeriod) return lastFactors;
  let table = factorTables.get(periodInSeconds);
  if (!table) {
    if (factorTables.size >= MAX_FACTOR_TABLES) {
      factorTables.clear();
      factorTables.set(1, ONE_SECOND);
    }
    table = new Float64Array(2 * TISSUES);
    // ln(2)/60 = 1.155245301e-02
    const exponent = -periodInSeconds * 1.155245301e-2;
    for (let ci = 0; ci < TISSUES; ci += 1) {
      table[ci] = 1.0 - Math.exp(exponent / buehlmannN2THalflife[ci]);
      table[TISSUES + ci] = 1.0 - Math.exp(exponent / buehlmannHeTHalflife[ci]);
    }
    factorTables.set(periodInSeconds, table);
  }
  lastPeriod = periodInSeconds;
  lastFactors = table;
  return table;
}

/**
 * Adds a period at the given pressure and gas to the tissues. `ccpo2` is the setpoint in
 * mbar. The SAC is not used, as in the core.
 */
export function addSegment(
  ds: DecoState,
  pressure: number,
  gasmix: GasMix,
  periodInSeconds: number,
  ccpo2: number,
  divemode: DiveMode,
  _sac: number,
  inPlanner: boolean,
): void {
  const inspired = pressure - waterVapour(inPlanner);
  let n2: number;
  let he: number;
  if (divemode === DiveMode.OC) {
    // As fillPressures() has it, without the object.
    n2 = (getN2(gasmix) / 1000.0) * inspired;
    he = (gasmix.he / 1000.0) * inspired;
  } else {
    const pressures = fillPressures(inspired, gasmix, ccpo2 / 1000.0, divemode);
    n2 = pressures.n2;
    he = pressures.he;
  }

  const factor = factors(periodInSeconds);
  const n2Sat = ds.tissueN2Sat;
  const heSat = ds.tissueHeSat;
  const saturation = ds.tissueInertgasSaturation;
  const guiding = ds.ciPointingToGuidingTissue;
  let icd = false;
  for (let ci = 0; ci < TISSUES; ci += 1) {
    const n2Before = n2Sat[ci];
    const heBefore = heSat[ci];
    const n2Oversat = n2 - n2Before;
    const heOversat = he - heBefore;
    const n2Change = n2Oversat * factor[ci];
    const heChange = heOversat * factor[TISSUES + ci];
    // Counterdiffusion is when in the leading tissue more N2 goes in than He comes out.
    if (ci === guiding && n2Oversat > 0.0 && heOversat < 0.0 && n2Change + heChange > 0) {
      icd = true;
    }
    const n2After = n2Before + n2Change;
    const heAfter = heBefore + heChange;
    n2Sat[ci] = n2After;
    heSat[ci] = heAfter;
    saturation[ci] = n2After + heAfter;
  }
  if (isVpmb(inPlanner)) calcCrushingPressure(ds, pressure);
  ds.icdWarning = icd;
}

// --- VPM-B -----------------------------------------------------------------------

function calcSurfacePhase(
  surfacePressure: number,
  hePressure: number,
  n2Pressure: number,
  heTimeConstant: number,
  n2TimeConstant: number,
  inPlanner: boolean,
): number {
  const inspiredN2 = (surfacePressure - waterVapour(inPlanner)) * NITROGEN_FRACTION;
  if (n2Pressure > inspiredN2) {
    return (
      (hePressure / heTimeConstant + (n2Pressure - inspiredN2) / n2TimeConstant) /
      (hePressure + n2Pressure - inspiredN2)
    );
  }
  if (hePressure + n2Pressure >= inspiredN2) {
    const gradientDecayTime =
      (1.0 / (n2TimeConstant - heTimeConstant)) * Math.log((inspiredN2 - n2Pressure) / hePressure);
    const gradientsIntegral =
      (hePressure / heTimeConstant) * (1.0 - Math.exp(-heTimeConstant * gradientDecayTime)) +
      ((n2Pressure - inspiredN2) / n2TimeConstant) *
        (1.0 - Math.exp(-n2TimeConstant * gradientDecayTime));
    return gradientsIntegral / (hePressure + n2Pressure - inspiredN2);
  }
  return 0;
}

export function vpmbStartGradient(ds: DecoState): void {
  const tension = 2.0 * (SURFACE_TENSION_GAMMA / SKIN_COMPRESSION_GAMMA_C);
  const skin = SKIN_COMPRESSION_GAMMA_C - SURFACE_TENSION_GAMMA;
  for (let ci = 0; ci < TISSUES; ci += 1) {
    const n2 = tension * (skin / ds.n2RegenRadius[ci]);
    const he = tension * (skin / ds.heRegenRadius[ci]);
    ds.initialN2Gradient[ci] = ds.bottomN2Gradient[ci] = n2;
    ds.initialHeGradient[ci] = ds.bottomHeGradient[ci] = he;
  }
}

/** The larger root of x^2 - b x + c == 0, for the critical volume of one gas. */
function nextGradient(initial: number, maxCrushingPressure: number, desatTime: number): number {
  const b =
    initial + (CRIT_VOLUME_LAMBDA * SURFACE_TENSION_GAMMA) / (SKIN_COMPRESSION_GAMMA_C * desatTime);
  const c =
    (SURFACE_TENSION_GAMMA * SURFACE_TENSION_GAMMA * CRIT_VOLUME_LAMBDA * maxCrushingPressure) /
    (SKIN_COMPRESSION_GAMMA_C * SKIN_COMPRESSION_GAMMA_C * desatTime);
  return 0.5 * (b + Math.sqrt(b * b - 4.0 * c));
}

export function vpmbNextGradient(
  ds: DecoState,
  decoTime: number,
  surfacePressure: number,
  inPlanner: boolean,
): void {
  const decoMinutes = decoTime / 60.0;
  for (let ci = 0; ci < TISSUES; ci += 1) {
    const desatTime =
      decoMinutes +
      calcSurfacePhase(
        surfacePressure,
        ds.tissueHeSat[ci],
        ds.tissueN2Sat[ci],
        Math.LN2 / buehlmannHeTHalflife[ci],
        Math.LN2 / buehlmannN2THalflife[ci],
        inPlanner,
      );
    ds.bottomN2Gradient[ci] = nextGradient(
      ds.initialN2Gradient[ci],
      ds.maxN2CrushingPressure[ci],
      desatTime,
    );
    ds.bottomHeGradient[ci] = nextGradient(
      ds.initialHeGradient[ci],
      ds.maxHeCrushingPressure[ci],
      desatTime,
    );
  }
}

/** A r^3 - B r^2 - C == 0. Solved with the help of mathematica. */
function solveCubic(A: number, B: number, C: number): number {
  const BA = B / A;
  const CA = C / A;
  const discriminant = CA * (4 * cube(BA) + 27 * CA);
  if (discriminant < 0.0) {
    // This should better not happen.
    reportError(
      'Complex solution for inner pressure encountered!\n' +
        ` A=${A.toFixed(6)}\tB=${B.toFixed(6)}\tC=${C.toFixed(6)}\n`,
    );
    return 0.0;
  }
  const denominator = Math.pow(
    cube(BA) + 1.5 * (9 * CA + Math.sqrt(3.0) * Math.sqrt(discriminant)),
    1 / 3.0,
  );
  return (BA + (BA * BA) / denominator + denominator) / 3.0;
}

export function nuclearRegeneration(ds: DecoState, seconds: number): void {
  const minutes = seconds / 60.0;
  const regenerated = 1.0 - Math.exp(-minutes / REGENERATION_TIME);
  const skin = 2.0 * (SKIN_COMPRESSION_GAMMA_C - SURFACE_TENSION_GAMMA);
  for (let ci = 0; ci < TISSUES; ci += 1) {
    const crushingN2 = 1.0 / (ds.maxN2CrushingPressure[ci] / skin + 1.0 / critRadiusN2);
    const crushingHe = 1.0 / (ds.maxHeCrushingPressure[ci] / skin + 1.0 / critRadiusHe);
    ds.n2RegenRadius[ci] = crushingN2 + (critRadiusN2 - crushingN2) * regenerated;
    ds.heRegenRadius[ci] = crushingHe + (critRadiusHe - crushingHe) * regenerated;
  }
}

/** The nucleons' inner pressure during the impermeable period. */
function calcInnerPressure(
  critRadius: number,
  onsetTension: number,
  currentAmbientPressure: number,
): number {
  const skin = 2.0 * (SKIN_COMPRESSION_GAMMA_C - SURFACE_TENSION_GAMMA);
  const onsetRadius = 1.0 / (GRADIENT_OF_IMPERM / skin + 1.0 / critRadius);
  const currentRadius = solveCubic(
    currentAmbientPressure - GRADIENT_OF_IMPERM + skin / onsetRadius,
    skin,
    onsetTension * Math.pow(onsetRadius, 3),
  );
  return (
    (onsetTension * onsetRadius * onsetRadius * onsetRadius) /
    (currentRadius * currentRadius * currentRadius)
  );
}

/** The crushing pressure at this moment. Updates the onset tension where there is need to. */
export function calcCrushingPressure(ds: DecoState, pressure: number): void {
  for (let ci = 0; ci < TISSUES; ci += 1) {
    const gasTension = ds.tissueN2Sat[ci] + ds.tissueHeSat[ci] + OTHER_GASES_PRESSURE;
    const gradient = pressure - gasTension;
    let n2 = gradient;
    let he = gradient;
    if (gradient <= GRADIENT_OF_IMPERM) {
      ds.crushingOnsetTension[ci] = gasTension;
    } else {
      // This leaves out the rest of the tissues too, as the core does.
      if (ds.maxAmbientPressure >= pressure) return;
      n2 = pressure - calcInnerPressure(critRadiusN2, ds.crushingOnsetTension[ci], pressure);
      he = pressure - calcInnerPressure(critRadiusHe, ds.crushingOnsetTension[ci], pressure);
    }
    if (ds.maxN2CrushingPressure[ci] < n2) ds.maxN2CrushingPressure[ci] = n2;
    if (ds.maxHeCrushingPressure[ci] < he) ds.maxHeCrushingPressure[ci] = he;
  }
  if (pressure > ds.maxAmbientPressure) ds.maxAmbientPressure = pressure;
}

// --- State -----------------------------------------------------------------------

export function clearVpmbState(ds: DecoState): void {
  ds.maxN2CrushingPressure.fill(0);
  ds.maxHeCrushingPressure.fill(0);
  ds.maxAmbientPressure = 0;
  ds.firstCeilingPressure = 0;
  ds.maxBottomCeilingPressure = 0;
}

/** Tissues of somebody who has not dived for long. */
export function clearDeco(ds: DecoState, surfacePressure: number, inPlanner: boolean): void {
  PRISTINE.copyInto(ds);
  ds.tissueN2Sat.fill(((surfacePressure - waterVapour(inPlanner)) * N2_IN_AIR) / 1000);
  ds.n2RegenRadius.fill(critRadiusN2);
  ds.heRegenRadius.fill(critRadiusHe);
  ds.gfLowPressureThisDive = surfacePressure + GF_LOW_POSITION_MIN;
  ds.ciPointingToGuidingTissue = -1;
}

/** The ceiling in mm, rounded down to a multiple of 3 m unless `smooth`. */
export function decoAllowedDepth(
  tissuesTolerance: number,
  surfacePressure: number,
  dive: Dive,
  smooth: boolean,
): number {
  const pressureDelta =
    tissuesTolerance > surfacePressure ? tissuesTolerance - surfacePressure : 0.0;
  const depth = relMbarToDepth(dive, lrint(pressureDelta * 1000));
  return smooth
    ? depth
    : lrint(Math.ceil(depth / DECO_STOPS_MULTIPLIER_MM) * DECO_STOPS_MULTIPLIER_MM);
}

/** The gradient factor at an ambient pressure, between the high and the low one. */
export function getGf(ds: DecoState, ambpressureBar: number, dive: Dive): number {
  const surface = getSurfacePressure(dive) / 1000.0;
  if (ds.gfLowPressureThisDive <= surface) return gfLow;
  return Math.max(
    gfLow,
    ((ambpressureBar - surface) / (ds.gfLowPressureThisDive - surface)) * (gfLow - gfHigh) + gfHigh,
  );
}

// --- The gradient factors that a VPM-B plan amounts to ------------------------------

export function regressiona(ds: DecoState): number {
  if (ds.sum1 <= 1) return 0.0;
  const avxy = ds.sumxy / ds.sum1;
  const avx = ds.sumx / ds.sum1;
  const avy = ds.sumy / ds.sum1;
  const avxx = ds.sumxx / ds.sum1;
  return (avxy - avx * avy) / (avxx - avx * avx);
}

export function regressionb(ds: DecoState): number {
  return ds.sum1 ? ds.sumy / ds.sum1 - (ds.sumx * regressiona(ds)) / ds.sum1 : 0.0;
}

export function resetRegression(ds: DecoState): void {
  ds.sum1 = 0;
  ds.sumxx = ds.sumx = 0;
  ds.sumy = ds.sumxy = 0.0;
}

export function updateRegression(ds: DecoState, dive: Dive): void {
  const depth = ds.plotDepth;
  if (!depth) return;
  ds.sum1 += 1;
  ds.sumx += depth;
  ds.sumxx += depth * depth;
  const ci = ds.ciPointingToGuidingTissue;
  const pressure = depthToBar(dive, depth);
  const n2Gradient = updateGradient(ds, pressure, ds.bottomN2Gradient[ci]);
  const heGradient = updateGradient(ds, pressure, ds.bottomHeGradient[ci]);
  const n2 = ds.tissueN2Sat[ci];
  const he = ds.tissueHeSat[ci];
  const totalGradient = (n2Gradient * n2 + heGradient * he) / (n2 + he);
  const buehlmannGradient =
    (1.0 / ds.buehlmannInertgasB[ci] - 1.0) * pressure + ds.buehlmannInertgasA[ci];
  const gf = (totalGradient - OTHER_GASES_PRESSURE) / buehlmannGradient;
  ds.sumxy += gf * depth;
  ds.sumy += gf;
  ds.plotDepth = 0;
}

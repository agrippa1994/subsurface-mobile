// AI-generated (Claude)
// core/deco.cpp has no test of its own upstream: testplan.cpp and testsurfacegf.cpp go through
// it. These are the properties of the model that those do not pin.

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  addSegment,
  buehlmannN2THalflife,
  clearDeco,
  decoAllowedDepth,
  DecoState,
  DecoStateCache,
  getGf,
  nuclearRegeneration,
  setGf,
  setVpmbConservatism,
  surfaceGradientFactor,
  TISSUES,
  tissueToleranceCalc,
  vpmbStartGradient,
} from '../../modules/ssrf-core/src/core/deco';
import { depthToBar } from '../../modules/ssrf-core/src/core/dive';
import { DiveMode, GASMIX_AIR, type GasMix } from '../../modules/ssrf-core/src/core/gas';
import { Dive } from '../../modules/ssrf-core/src/core/model';
import { DecoMode, defaultPrefs, prefs } from '../../modules/ssrf-core/src/core/prefs';

const SURFACE = 1.013;
const TRIMIX: GasMix = { o2: 180, he: 450 };
const NITROX: GasMix = { o2: 500, he: 0 };

let ds: DecoState;
let dive: Dive;

beforeEach(() => {
  Object.assign(prefs, defaultPrefs());
  setGf(30, 75);
  setVpmbConservatism(3);
  ds = new DecoState();
  dive = new Dive();
  clearDeco(ds, SURFACE, false);
});

afterEach(() => {
  Object.assign(prefs, defaultPrefs());
});

const breathe = (pressure: number, seconds: number, mix = GASMIX_AIR, inPlanner = false): void =>
  addSegment(ds, pressure, mix, seconds, 0, DiveMode.OC, 0, inPlanner);

const limit = (pressure: number, inPlanner = false): number =>
  tissueToleranceCalc(ds, dive, pressure, inPlanner);

describe('tissues', () => {
  it('begin in equilibrium with air, 0.0627 bar of it water', () => {
    for (const n2 of ds.tissueN2Sat) expect(n2).toBeCloseTo((SURFACE - 0.0627) * 0.781, 12);
    expect([...ds.tissueHeSat]).toEqual(new Array(TISSUES).fill(0));
    limit(SURFACE);
    expect(surfaceGradientFactor(ds, SURFACE)).toBe(0);
  });

  it('are half way to the inspired pressure after their half-life', () => {
    const before = ds.tissueN2Sat[3];
    breathe(4, buehlmannN2THalflife[3] * 60);
    const inspired = (4 - 0.0627) * 0.791;
    expect(ds.tissueN2Sat[3]).toBeCloseTo((before + inspired) / 2, 6);
  });

  it('take as much in seconds as in one step', () => {
    const inSeconds = ds.clone();
    breathe(4, 600, TRIMIX);
    for (let i = 0; i < 600; i += 1) {
      addSegment(inSeconds, 4, TRIMIX, 1, 0, DiveMode.OC, 0, false);
    }
    for (let ci = 0; ci < TISSUES; ci += 1) {
      expect(inSeconds.tissueN2Sat[ci]).toBeCloseTo(ds.tissueN2Sat[ci], 9);
      expect(inSeconds.tissueHeSat[ci]).toBeCloseTo(ds.tissueHeSat[ci], 9);
    }
  });

  it('get no inert gas from a loop whose setpoint is the ambient pressure', () => {
    addSegment(ds, 1.3, GASMIX_AIR, 3600, 1300, DiveMode.CCR, 0, false);
    expect(ds.tissueN2Sat[0]).toBeLessThan(0.001);
  });

  it('warn of counterdiffusion when more nitrogen goes in than helium comes out', () => {
    breathe(7, 1200, { o2: 210, he: 100 });
    limit(7);
    breathe(3, 60, GASMIX_AIR);
    expect(ds.icdWarning).toBe(false);
    breathe(10, 60, GASMIX_AIR);
    expect(ds.icdWarning).toBe(true);
  });
});

describe('the ceiling', () => {
  it('is at the surface within the limits, and below it after a deep dive', () => {
    breathe(4, 300);
    expect(decoAllowedDepth(limit(4), SURFACE, dive, true)).toBe(0);
    breathe(6, 1800);
    const smooth = decoAllowedDepth(limit(6), SURFACE, dive, true);
    expect(smooth).toBeGreaterThan(3000);
    const stop = decoAllowedDepth(limit(6), SURFACE, dive, false);
    expect(stop % 3000).toBe(0);
    expect(stop - smooth).toBeGreaterThanOrEqual(0);
    expect(stop - smooth).toBeLessThan(3000);
  });

  it('is deeper with lower gradient factors, the high one counting on the way up', () => {
    breathe(6, 1800);
    const at = (low: number, high: number): number => {
      setGf(low, high);
      return tissueToleranceCalc(ds.clone(), dive, 6, false);
    };
    expect(at(30, 75)).toBeGreaterThan(at(60, 75));
    setGf(30, 75);
    limit(6);
    breathe(2.5, 1200);
    expect(at(30, 60)).toBeGreaterThan(at(30, 90));
    // -1 leaves a factor as it was.
    expect(at(-1, 60)).toBe(at(30, 60));
  });

  it('has the low gradient factor at its deepest and the high one at the surface', () => {
    breathe(6, 1800);
    limit(6);
    expect(getGf(ds, ds.gfLowPressureThisDive, dive)).toBeCloseTo(0.3, 12);
    expect(getGf(ds, SURFACE, dive)).toBeCloseTo(0.75, 12);
  });
});

describe('VPM-B', () => {
  /** The ceiling in bar after 25 minutes at 45 m. */
  function ceiling(conservatism: number): number {
    setVpmbConservatism(conservatism);
    clearDeco(ds, SURFACE, true);
    const pressure = depthToBar(dive, 45000);
    for (let i = 0; i < 1500; i += 1) breathe(pressure, 1, GASMIX_AIR, true);
    nuclearRegeneration(ds, 1500);
    vpmbStartGradient(ds);
    return limit(pressure, true);
  }

  beforeEach(() => {
    prefs.plannerDecoMode = DecoMode.VPMB;
  });

  it('counts for a planner only, if it is the planner that is set to it', () => {
    clearDeco(ds, SURFACE, true);
    expect(ds.tissueN2Sat[0]).toBeCloseTo((SURFACE - 0.0493) * 0.781, 12);
    clearDeco(ds, SURFACE, false);
    expect(ds.tissueN2Sat[0]).toBeCloseTo((SURFACE - 0.0627) * 0.781, 12);
  });

  it('has a deeper ceiling the more conservative it is, up to 4', () => {
    const levels = [0, 1, 2, 3, 4].map(ceiling);
    expect(levels[0]).toBeGreaterThan(SURFACE);
    expect(levels).toEqual([...levels].sort((a, b) => a - b));
    expect(new Set(levels).size).toBe(5);
    expect(ceiling(9)).toBe(levels[4]);
    expect(ceiling(-2)).toBe(levels[0]);
  });
});

describe('DecoStateCache', () => {
  it('gives back the state as it was', () => {
    breathe(6, 600, TRIMIX);
    const cache = new DecoStateCache();
    expect(cache.filled).toBe(false);
    cache.restore(ds, false); // nothing in it, nothing happens
    const before = ds.clone();
    cache.cache(ds);
    breathe(2, 600, NITROX);
    ds.decoTime = 99;
    expect(ds).not.toEqual(before);
    cache.restore(ds, false);
    expect(ds).toEqual(before);
  });

  it('leaves the gradients and the first ceiling of VPM-B alone if asked to', () => {
    const cache = new DecoStateCache();
    cache.cache(ds);
    ds.bottomN2Gradient.fill(1);
    ds.initialHeGradient.fill(2);
    ds.firstCeilingPressure = 3000;
    ds.tissueHeSat.fill(4);
    cache.restore(ds, true);
    expect(ds.bottomN2Gradient[5]).toBe(1);
    expect(ds.initialHeGradient[5]).toBe(2);
    expect(ds.firstCeilingPressure).toBe(3000);
    expect(ds.tissueHeSat[5]).toBe(0);
  });
});

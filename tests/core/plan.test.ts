// AI-generated (Claude)
// subsurface/tests/testplan.cpp, every case of it. Unlike there each test plans on a dive of
// its own, so that none depends on the cylinders another one has left behind. What the C++
// prints (the dive, the first ceiling) is left out.

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { DecoState, DecoStateCache } from '../../modules/ssrf-core/src/core/deco';
import {
  gasMod,
  getCylinder,
  getGasmixAtTime,
  getOrCreateCylinder,
} from '../../modules/ssrf-core/src/core/dive';
import { getDepthAtTime } from '../../modules/ssrf-core/src/core/divecomputer';
import { clearDiveFileData } from '../../modules/ssrf-core/src/core/divelist';
import { resetCylinders } from '../../modules/ssrf-core/src/core/equipment';
import { takeErrors } from '../../modules/ssrf-core/src/core/errors';
import { DiveMode, getO2, type GasMix } from '../../modules/ssrf-core/src/core/gas';
import { CylinderUse, Dive } from '../../modules/ssrf-core/src/core/model';
import { lrint } from '../../modules/ssrf-core/src/core/numeric';
import {
  cloneDivePlan,
  DivePlan,
  getCylinderidAtTime,
  plan,
  planAddSegment,
  PlannerError,
} from '../../modules/ssrf-core/src/core/planner';
import {
  DecoMode,
  defaultPrefs,
  LengthUnit,
  prefs,
  SI_UNITS,
} from '../../modules/ssrf-core/src/core/prefs';
import {
  createPlotInfoNew,
  getPlotPressure,
  type PlotInfo,
} from '../../modules/ssrf-core/src/core/profile';
import { feetToMm, mOrFt } from '../../modules/ssrf-core/src/core/units';

const { OC, CCR, PSCR } = DiveMode;
const ATM = 1013;

/** In percent. */
const mix = (o2: number, he = 0): GasMix => ({ o2: o2 * 10, he: he * 10 });
const EAN36 = mix(36);
const EAN50 = mix(50);
const OXYGEN = mix(100);

let dive: Dive;
let ds: DecoState;

beforeEach(() => {
  clearDiveFileData();
  Object.assign(prefs, defaultPrefs());
  dive = new Dive();
  ds = new DecoState();
  takeErrors();
});

afterEach(() => {
  Object.assign(prefs, defaultPrefs());
});

/** setupPrefs() */
function setupPrefs(decoMode = DecoMode.BUEHLMANN, length = LengthUnit.METERS): void {
  const rate = Math.trunc(feetToMm(30) / 60);
  Object.assign(prefs, {
    ascrate50: rate,
    ascrate75: rate,
    ascratestops: rate,
    ascratelast6m: Math.trunc(feetToMm(10) / 60),
    lastStop: true,
    plannerDecoMode: decoMode,
    units: { ...SI_UNITS, length },
  });
}

/** setupPrefsVpmb() */
function setupPrefsVpmb(): void {
  const rate = Math.trunc(10000 / 60);
  Object.assign(prefs, {
    ascrate50: rate,
    ascrate75: rate,
    ascratestops: rate,
    ascratelast6m: rate,
    descrate: 99000 / 60,
    lastStop: false,
    plannerDecoMode: DecoMode.VPMB,
    vpmbConservatism: 0,
  });
}

type Tank = { gas: GasMix; litres?: number; bar?: number; use?: CylinderUse };

/** What every set-up begins with: the plan, and the cylinders of the dive. */
function setup(tanks: Tank[], surfacePressure = 0): DivePlan {
  const diveplan = new DivePlan();
  diveplan.salinity = 10300;
  diveplan.surfacePressure = ATM;
  diveplan.bottomsac = prefs.bottomsac;
  diveplan.decosac = prefs.decosac;
  tanks.forEach(({ gas, litres = 0, bar = 0, use = CylinderUse.OC_GAS }, i) => {
    const cylinder = getOrCreateCylinder(dive, i);
    cylinder.gasmix = gas;
    if (litres) cylinder.size = litres * 1000;
    if (bar) cylinder.workingpressure = bar * 1000;
    cylinder.cylinderUse = use;
  });
  if (surfacePressure) dive.surfacePressure = surfacePressure;
  resetCylinders(dive, true);
  return diveplan;
}

/** Offers the cylinders from the second on for the ascent, at their depth for 1.6 bar. */
function offerGases(diveplan: DivePlan, divemode = OC): void {
  dive.cylinders.slice(1).forEach(({ gasmix }, i) => {
    const depth = gasMod(dive, gasmix, 1600, mOrFt(3, 10));
    planAddSegment(diveplan, 0, depth, i + 1, 0, true, divemode);
  });
}

/** The descent to a depth at mm per minute, and the rest of the minutes there. */
function square(
  diveplan: DivePlan,
  depth: number,
  minutes: number,
  rate: number,
  divemode = OC,
): void {
  const droptime = Math.trunc((depth * 60) / rate);
  planAddSegment(diveplan, droptime, depth, 0, 0, true, divemode);
  planAddSegment(diveplan, minutes * 60 - droptime, depth, 0, 0, true, divemode);
}

function run(diveplan: DivePlan): PlannerError {
  return plan(ds, diveplan, dive, 0, 60, new DecoStateCache(), true, false, null);
}

/** bar */
const minimumGas = (diveplan: DivePlan): number =>
  lrint((diveplan.dp.find((dp) => dp.minimumGas !== 0)?.minimumGas ?? 0) / 1000.0);

/** The index, the oxygen in percent, and the depth of a gas change. */
function gasChange(n: number): [number, number, number] {
  const dc = dive.dcs[0];
  const event = dc.events[n];
  return [event.gasIndex, event.value, getDepthAtTime(dc, event.time)];
}

/**
 * compareDecoTime(): the benchmark has to be met to 1% and a minute. The C++ only reports a
 * difference from the runtime that Subsurface is known for; here it is an expectation.
 */
function expectRuntime(benchmark: number, known: number): void {
  const actual = dive.dcs[0].duration;
  expect(Math.abs(actual - benchmark)).toBeLessThanOrEqual(lrint(0.01 * benchmark + 60));
  expect(actual).toBe(known);
}

// --- The plans ---------------------------------------------------------------------

function setupPlan(): DivePlan {
  const diveplan = setup([
    { gas: mix(15, 45), litres: 36, bar: 232 },
    { gas: EAN36 },
    { gas: OXYGEN },
  ]);
  diveplan.gflow = diveplan.gfhigh = 100;
  offerGases(diveplan);
  square(diveplan, mOrFt(79, 260), 30, mOrFt(23, 75));
  return diveplan;
}

function setupPlanVpmb30m20min(): DivePlan {
  const diveplan = setup([{ gas: mix(21), litres: 36, bar: 232 }], ATM);
  square(diveplan, mOrFt(30, 100), 20, mOrFt(18, 60));
  return diveplan;
}

function setupPlanVpmb100mTo70m30min(): DivePlan {
  const tanks: Tank[] = [
    { gas: mix(12, 65), litres: 36, bar: 232 },
    { gas: mix(21, 35) },
    { gas: EAN50 },
    { gas: OXYGEN },
  ];
  const diveplan = setup(tanks, ATM);
  offerGases(diveplan);
  square(diveplan, mOrFt(100, 330), 20, mOrFt(18, 60));
  planAddSegment(diveplan, 3 * 60, mOrFt(70, 230), 0, 0, true, OC);
  planAddSegment(diveplan, (30 - 20 - 3) * 60, mOrFt(70, 230), 0, 0, true, OC);
  return diveplan;
}

function setupPlanCcr(): DivePlan {
  const tanks: Tank[] = [
    { gas: mix(20, 21), litres: 3, bar: 200, use: CylinderUse.DILUENT },
    { gas: mix(53) },
    { gas: mix(19, 33) },
  ];
  for (const [i, tank] of tanks.entries()) {
    getOrCreateCylinder(dive, i).depth = gasMod(dive, tank.gas, 1600, mOrFt(3, 10));
  }
  const diveplan = setup(tanks);
  diveplan.gflow = 50;
  diveplan.gfhigh = 70;
  planAddSegment(diveplan, 0, dive.cylinders[1].depth, 1, 0, false, OC);
  planAddSegment(diveplan, 0, dive.cylinders[2].depth, 2, 0, false, OC);
  planAddSegment(diveplan, 20 * 60, mOrFt(60, 197), 0, 1300, true, CCR);
  return diveplan;
}

function setupPlanRecreational(depth: number, minutes: number): DivePlan {
  const diveplan = setup([{ gas: mix(21), litres: 24, bar: 232 }]);
  diveplan.gflow = diveplan.gfhigh = 100;
  square(diveplan, depth, minutes, mOrFt(23, 75));
  return diveplan;
}

/** The ascent switch to oxygen needs no stop, so its waypoint takes no time. */
function setupPlanPscr30mEan32Ean50O2(): DivePlan {
  const tanks: Tank[] = [
    { gas: mix(32), litres: 18, bar: 232 },
    { gas: EAN50, litres: 11, bar: 232 },
    { gas: OXYGEN, litres: 7, bar: 232 },
  ];
  const diveplan = setup(tanks, ATM);
  diveplan.gflow = 35;
  diveplan.gfhigh = 75;
  offerGases(diveplan, PSCR);
  square(diveplan, mOrFt(30, 100), 20, mOrFt(18, 60), PSCR);
  return diveplan;
}

/** When the plan changes to cylinder 2 in no time, -1 for never. */
function zeroDurationO2Switch(diveplan: DivePlan): number {
  const index = diveplan.dp.findIndex((dp, i) => {
    const before = diveplan.dp[i - 1];
    return before && dp.cylinderid === 2 && before.cylinderid !== 2 && dp.time === before.time
      ? dp.time > 0
      : false;
  });
  return index < 0 ? -1 : diveplan.dp[index].time;
}

// --- The cases ---------------------------------------------------------------------

describe('Buehlmann', () => {
  it('testMetric', () => {
    setupPrefs();
    const diveplan = setupPlan();
    run(diveplan);
    expect(minimumGas(diveplan)).toBe(148);
    expect(dive.dcs[0].events.length).toBeGreaterThanOrEqual(2);
    expect(gasChange(0)).toEqual([1, 36, 33000]);
    expect(gasChange(1)).toEqual([2, 100, 6000]);
    expectRuntime(109 * 60, 109 * 60);
  });

  it('testImperial', () => {
    setupPrefs(DecoMode.BUEHLMANN, LengthUnit.FEET);
    const diveplan = setupPlan();
    run(diveplan);
    expect(minimumGas(diveplan)).toBe(155);
    expect(dive.dcs[0].events.length).toBeGreaterThanOrEqual(2);
    expect(gasChange(0)).toEqual([1, 36, 33528]);
    expect(gasChange(1)).toEqual([2, 100, 6096]);
    expectRuntime(111 * 60 - 2, 111 * 60 - 2);
  });
});

describe('VPM-B', () => {
  beforeEach(setupPrefsVpmb);

  it('testVpmbMetric45m30minTx', () => {
    const diveplan = setup([
      { gas: mix(21, 35), litres: 24, bar: 232 },
      { gas: EAN50 },
      { gas: OXYGEN },
    ]);
    diveplan.gflow = diveplan.gfhigh = 100;
    offerGases(diveplan);
    square(diveplan, mOrFt(45, 150), 30, mOrFt(23, 75));
    run(diveplan);
    expect(minimumGas(diveplan)).toBe(108);
  });

  it('testVpmbMetric60m10minTx', () => {
    const diveplan = setup([
      { gas: mix(18, 45), litres: 24, bar: 232 },
      { gas: mix(50, 15) },
      { gas: OXYGEN },
    ]);
    diveplan.gflow = diveplan.gfhigh = 100;
    offerGases(diveplan);
    square(diveplan, mOrFt(60, 200), 10, mOrFt(23, 75));
    run(diveplan);
    expect(minimumGas(diveplan)).toBe(162);
  });

  it('testVpmbMetric60m30minAir', () => {
    const diveplan = setup([{ gas: mix(21), litres: 100, bar: 232 }], ATM);
    square(diveplan, mOrFt(60, 200), 30, mOrFt(99, 330));
    run(diveplan);
    expect(minimumGas(diveplan)).toBe(180);
    expectRuntime(141 * 60 + 20, 139 * 60 + 20);
  });

  it('testVpmbMetric60m30minEan50', () => {
    const diveplan = setup([{ gas: mix(21), litres: 36, bar: 232 }, { gas: EAN50 }], ATM);
    offerGases(diveplan);
    square(diveplan, mOrFt(60, 200), 30, mOrFt(99, 330));
    run(diveplan);
    expect(minimumGas(diveplan)).toBe(155);
    expect(gasChange(0)).toEqual([1, 50, 21000]);
    expectRuntime(95 * 60 + 20, 96 * 60 + 20);
  });

  it('testVpmbMetric60m30minTx', () => {
    const diveplan = setup([{ gas: mix(18, 45), litres: 36, bar: 232 }, { gas: EAN50 }], ATM);
    offerGases(diveplan);
    square(diveplan, mOrFt(60, 200), 30, mOrFt(99, 330));
    run(diveplan);
    expect(minimumGas(diveplan)).toBe(159);
    expect(gasChange(0)).toEqual([1, 50, 21000]);
    expectRuntime(89 * 60 + 20, 89 * 60 + 20);
  });

  it.each([
    { name: 'testVpmbMetric100m60min', litres: 200, minutes: 60, gas: 157, runtimes: [311, 315] },
    { name: 'testVpmbMetric100m10min', litres: 60, minutes: 10, gas: 175, runtimes: [58, 57] },
  ])('$name', ({ litres, minutes, gas, runtimes: [benchmark, known] }) => {
    const diveplan = setup(
      [{ gas: mix(18, 45), litres, bar: 232 }, { gas: EAN50 }, { gas: OXYGEN }],
      ATM,
    );
    offerGases(diveplan);
    square(diveplan, mOrFt(100, 330), minutes, mOrFt(99, 330));
    run(diveplan);
    expect(minimumGas(diveplan)).toBe(gas);
    expect(gasChange(0)).toEqual([1, 50, 21000]);
    expect(gasChange(1)).toEqual([2, 100, 6000]);
    expectRuntime(benchmark * 60 + 20, known * 60 + 20);
  });

  it('testMultipleGases', () => {
    const diveplan = setup([{ gas: EAN36, litres: 36, bar: 232 }, { gas: mix(11, 50) }], ATM);
    planAddSegment(diveplan, 120, 40000, 0, 0, true, OC);
    planAddSegment(diveplan, 18 * 60, 40000, 0, 0, true, OC);
    planAddSegment(diveplan, 10 * 60, 10000, 1, 0, true, OC);
    planAddSegment(diveplan, 5 * 60, 10000, 0, 0, true, OC);
    run(diveplan);
    expect(getO2(getGasmixAtTime(dive, dive.dcs[0], 20 * 60 + 1))).toBe(110);
    expectRuntime(2480, 2480);
  });

  it('testVpmbMetricMultiLevelAir', () => {
    const diveplan = setup([{ gas: mix(21), litres: 200, bar: 232 }], ATM);
    square(diveplan, mOrFt(20, 66), 10, mOrFt(99, 330));
    planAddSegment(diveplan, 60, mOrFt(60, 200), 0, 0, true, OC);
    planAddSegment(diveplan, 29 * 60, mOrFt(60, 200), 0, 0, true, OC);
    run(diveplan);
    expect(minimumGas(diveplan)).toBe(101);
    expectRuntime(167 * 60 + 20, 169 * 60 + 20);
  });

  // That one plan does not reach into the next. Not about repetitive dives.
  it('testVpmbMetricRepeat', () => {
    const first = setupPlanVpmb30m20min();
    run(first);
    expect(minimumGas(first)).toBe(61);
    expectRuntime(27 * 60 + 20, 27 * 60 + 20);
    const firstRuntime = dive.dcs[0].duration;

    const second = setupPlanVpmb100mTo70m30min();
    run(second);
    expect(minimumGas(second)).toBe(85);
    expect(dive.dcs[0].events.length).toBeGreaterThanOrEqual(3);
    expect(dive.dcs[0].events[0].gasMix).toEqual(mix(21, 35));
    expect(gasChange(0)[0]).toBe(1);
    expect(gasChange(0)[2]).toBe(63000);
    expect(gasChange(1)).toEqual([2, 50, 21000]);
    expect(gasChange(2)).toEqual([3, 100, 6000]);
    expectRuntime(127 * 60 + 20, 127 * 60 + 20);

    const third = setupPlanVpmb30m20min();
    run(third);
    expect(minimumGas(third)).toBe(61);
    expect(dive.dcs[0].duration).toBe(firstRuntime);
  });
});

describe('rebreathers', () => {
  // https://groups.google.com/g/subsurface-divelog/c/8N3cTz2Zv5E
  it('testCcrBailoutGasSelection', () => {
    setupPrefs();
    dive.dcs[0].divemode = CCR;
    prefs.dobailout = true;
    run(setupPlanCcr());
    const at = (time: number) => getCylinder(dive, getCylinderidAtTime(dive, dive.dcs[0], time));
    expect(at(20 * 60 - 1).cylinderUse).toBe(CylinderUse.DILUENT);
    expect(getO2(at(20 * 60 - 1).gasmix)).toBe(200);
    // The deep bailout, and then the shallow one.
    expect(at(20 * 60 + 1).cylinderUse).toBe(CylinderUse.OC_GAS);
    expect(getO2(at(20 * 60 + 1).gasmix)).toBe(190);
    expect(at(30 * 60).cylinderUse).toBe(CylinderUse.OC_GAS);
    expect(getO2(at(30 * 60).gasmix)).toBe(530);
    expectRuntime(51 * 60, 51 * 60);
  });

  it('testZeroDurationO2SwitchSampleOrder', () => {
    setupPrefs();
    dive.dcs[0].divemode = PSCR;
    const diveplan = setupPlanPscr30mEan32Ean50O2();
    run(diveplan);
    expect(zeroDurationO2Switch(diveplan)).toBeGreaterThan(0);
    const { samples } = dive.dcs[0];
    expect(samples.length).toBeGreaterThan(1);
    for (let i = 1; i < samples.length; i += 1) {
      expect(samples.time.get(i)).toBeGreaterThanOrEqual(samples.time.get(i - 1));
    }
  });

  // The outgoing cylinder has no sensor reading at the second of the switch, and still its
  // final pressure in the plot.
  it('testZeroDurationO2SwitchPressureAttribution', () => {
    setupPrefs();
    dive.dcs[0].divemode = PSCR;
    const diveplan = setupPlanPscr30mEan32Ean50O2();
    run(diveplan);
    // A cylinder that is not used would have no pressure in the plot for another reason.
    for (const { start, end } of dive.cylinders) {
      expect(start).not.toBe(0);
      expect(end).not.toBe(0);
      expect(start).not.toBe(end);
    }
    expect(dive.dcs[0].tankSensorMappings).toEqual([]);
    const switchSecond = zeroDurationO2Switch(diveplan);
    expect(switchSecond).toBeGreaterThan(0);

    const pi = createPlotInfoNew(dive, dive.dcs[0], ds);
    const sensor = (info: PlotInfo, i: number, cylinder: number) =>
      info.sensorPressure[cylinder + i * info.nrCylinders];
    const at = [...pi.sec.keys()].filter((i) => i < pi.nr && pi.sec[i] === switchSecond);
    expect(at.length).toBeGreaterThan(0);
    const [, ean50, oxygen] = dive.cylinders;
    expect(sensor(pi, at[0], 1)).toBe(0);
    expect(getPlotPressure(pi, at[0], 1)).toBe(ean50.end);
    expect(sensor(pi, at[0], 2)).toBe(oxygen.start);
    for (const i of at) expect(getPlotPressure(pi, i, 2)).toBeLessThanOrEqual(oxygen.start);
  });
});

describe('recreational mode', () => {
  beforeEach(() => {
    setupPrefs(DecoMode.RECREATIONAL);
    prefs.reserveGas = 40000;
  });

  it('testRecreationalWithinNDL', () => {
    expect(run(setupPlanRecreational(mOrFt(20, 66), 20))).toBe(PlannerError.OK);
  });

  // Flagged, and not a plan that goes through the ceiling without a word.
  it('testRecreationalExceedingNDL', () => {
    expect(run(setupPlanRecreational(mOrFt(50, 165), 50))).toBe(
      PlannerError.RECREATIONAL_EXCEEDS_NDL,
    );
  });
});

describe('beyond testplan.cpp', () => {
  it('plans without tissues of the past the same with a cache as without', () => {
    setupPrefs();
    const diveplan = setupPlan();
    const again = cloneDivePlan(diveplan);
    const cache = new DecoStateCache();
    plan(ds, diveplan, dive, 0, 60, cache, true, false, null);
    expect(cache.filled).toBe(true);
    plan(new DecoState(), again, dive, 0, 60, cache, true, false, null);
    expect(again.dp).toEqual(diveplan.dp);
  });

  // 32 bits are too few for the sum of depth times time here, see averageMaxDepth().
  it('knows the average depth of a long and deep dive', () => {
    setupPrefs();
    prefs.ascrate75 = 100;
    const diveplan = setup([{ gas: mix(10, 70), litres: 200, bar: 232 }], ATM);
    diveplan.gflow = 30;
    diveplan.gfhigh = 75;
    planAddSegment(diveplan, 60, 150000, 0, 0, true, OC);
    planAddSegment(diveplan, 4 * 3600, 150000, 0, 0, true, OC);
    run(diveplan);
    const ascent = diveplan.dp.find((dp) => !dp.entered)!;
    // At the rate for the deepest quarter: 100 mm/s, and not the 152 of the others. The step
    // that ends at a stop level may be a shorter way.
    const seconds = ascent.time - 4 * 3600 - 60;
    expect((150000 - ascent.depth) / seconds).toBeCloseTo(100, -1);
  });
});

// AI-generated (Claude)
// Port of core/equipment.cpp: cylinders and weights. Left out is the list of weight types,
// which only a Qt model reads.

import { gasMod } from './dive';
import { reportInfo } from './errors';
import { type GasMix, gasCompressibilityFactor, gasmixDistance } from './gas';
import { Cylinder, CylinderUse, type Dive, state, type WeightSystem } from './model';
import { idiv, lrint } from './numeric';
import { prefs } from './prefs';
import { barToAtm, cuftToL, mbarToAtm, mOrFt, psiToBar, psiToMbar } from './units';

/**
 * What the breathing gas is when there is no cylinder. The planner has one dive segment at the
 * surface "from" the cylinder after the last one. Never write into it.
 */
export const SURFACE_AIR_CYLINDER: Cylinder = Object.freeze(new Cylinder());

/** `cylinder_table::operator[]` */
export function cylinderAt(cylinders: Cylinder[], index: number): Cylinder {
  if (index >= 0 && index < cylinders.length) return cylinders[index];
  if (index !== cylinders.length) {
    reportInfo(`Warning: accessing invalid cylinder ${index} (${cylinders.length} existing)`);
  }
  return SURFACE_AIR_CYLINDER;
}

export const cloneCylinder = (cylinder: Cylinder): Cylinder =>
  Object.assign(new Cylinder(), cylinder);

export const cylinderuseText = ['OC-gas', 'diluent', 'oxygen', 'not used', 'Travel Gas'];

/** -1 if it is none. */
export const cylinderuseFromText = (text: string): CylinderUse | -1 =>
  cylinderuseText.indexOf(text);

/** Breathed open circuit. */
export const isOc = (cylinder: Cylinder): boolean =>
  cylinder.cylinderUse === CylinderUse.OC_GAS || cylinder.cylinderUse === CylinderUse.TRAVEL_OC;

/** The ml of gas in the cylinder at a pressure in mbar. */
export function gasVolume(cylinder: Cylinder, pressure: number): number {
  const bar = pressure / 1000.0;
  const zFactor = gasCompressibilityFactor(cylinder.gasmix, bar);
  return lrint((cylinder.size * barToAtm(bar)) / zFactor);
}

/** The cylinder with the closest mix, of that use if one is given. -1 for none. */
export function findBestGasmixMatch(
  mix: GasMix,
  cylinders: Cylinder[],
  use: CylinderUse | null = null,
): number {
  let best = -1;
  let score = Infinity;
  for (let i = 0; i < cylinders.length; i += 1) {
    if (use !== null && cylinders[i].cylinderUse !== use) continue;
    const distance = gasmixDistance(mix, cylinders[i].gasmix);
    if (distance < score) {
      best = i;
      score = distance;
    }
  }
  return best;
}

export const sameWeightsystem = (a: WeightSystem, b: WeightSystem): boolean =>
  a.weight === b.weight && a.description === b.description;

export function removeCylinder(dive: Dive, index: number): void {
  dive.cylinders.splice(index, 1);
}

// --- Cylinder types -------------------------------------------------------------

/** A cylinder type. Metric ones have `ml` and `bar`, the others `cuft` and `psi`. */
export type TankInfo = { name: string; cuft: number; ml: number; psi: number; bar: number };

const metric = (name: string, ml: number, bar: number): TankInfo => ({
  name,
  cuft: 0,
  ml,
  psi: 0,
  bar,
});
const imperial = (name: string, cuft: number, psi: number): TankInfo => ({
  name,
  cuft,
  ml: 0,
  psi,
  bar: 0,
});

export const defaultTankInfoTable = (): TankInfo[] => [
  metric('10.0L', 10000, 0),
  metric('11.1L', 11100, 0),

  imperial('AL40', 40, 3000),
  imperial('AL50', 50, 3000),
  imperial('AL63', 63, 3000),
  imperial('AL72', 72, 3000),
  imperial('AL80', 80, 3000),
  imperial('AL100', 100, 3300),

  metric('ALU7', 7000, 200),

  imperial('LP85', 85, 2640),
  imperial('LP95', 95, 2640),
  imperial('LP108', 108, 2640),
  imperial('LP121', 121, 2640),

  imperial('HP65', 65, 3442),
  imperial('HP80', 80, 3442),
  imperial('HP100', 100, 3442),
  imperial('HP117', 117, 3442),
  imperial('HP119', 119, 3442),
  imperial('HP130', 130, 3442),

  metric('3L 232 bar', 3000, 232),
  metric('3L 300 bar', 3000, 300),
  metric('10L 200 bar', 10000, 200),
  metric('10L 232 bar', 10000, 232),
  metric('10L 300 bar', 10000, 300),
  metric('12L 200 bar', 12000, 200),
  metric('12L 232 bar', 12000, 232),
  metric('12L 300 bar', 12000, 300),
  metric('15L 200 bar', 15000, 200),
  metric('15L 232 bar', 15000, 232),
  metric('D7 232 bar', 14000, 232),
  metric('D7 300 bar', 14000, 300),
  metric('D8.5 232 bar', 17000, 232),
  metric('D12 232 bar', 24000, 232),
  metric('D13 232 bar', 26000, 232),
  metric('D15 232 bar', 30000, 232),
  metric('D16 232 bar', 32000, 232),
  metric('D18 232 bar', 36000, 232),
  metric('D20 232 bar', 40000, 232),
];

/**
 * `tank_info_table`: the built-in types and those of the dives that were read since the last
 * reset. By name, in the order they came.
 */
const tankInfos = new Map<string, TankInfo>();

export const getTankInfo = (name: string): TankInfo | undefined => tankInfos.get(name);

/** ml and mbar. */
export function extractTankInfo(info: TankInfo): { size: number; workingpressure: number } {
  const workingpressure = info.bar !== 0 ? info.bar * 1000 : psiToMbar(info.psi);
  let size = 0;
  if (info.ml !== 0) size = info.ml;
  else if (workingpressure !== 0) {
    size = lrint((cuftToL(info.cuft) * 1000) / mbarToAtm(workingpressure));
  }
  return { size, workingpressure };
}

/** Remembers a type not seen before. */
export function addCylinderDescription(cylinder: Cylinder): void {
  const name = cylinder.description;
  if (name === '' || tankInfos.has(name)) return;
  tankInfos.set(name, metric(name, cylinder.size, idiv(cylinder.workingpressure, 1000)));
}

/** The built-in types and those of the log. */
export function resetTankInfoTable(): void {
  tankInfos.clear();
  if (prefs.displayDefaultTankInfos) {
    for (const info of defaultTankInfoTable()) tankInfos.set(info.name, info);
  }
  for (const dive of state.log.dives) dive.cylinders.forEach(addCylinderDescription);
}

// --- New cylinders, and those of the planner ----------------------------------------

/** mm. How deep the gas can be breathed as a decompression gas. */
export const calculateDecoSwitchDepth = (dive: Dive, mix: GasMix): number =>
  gasMod(dive, mix, prefs.decopo2, mOrFt(3, 10));

export function normalizeImportedCylinderDepths(dive: Dive): void {
  for (const cylinder of dive.cylinders) {
    if (cylinder.depth === 0) cylinder.depth = calculateDecoSwitchDepth(dive, cylinder.gasmix);
  }
}

/** For a plan: all cylinders have a depth, and with `trackGas` they are full. */
export function resetCylinders(dive: Dive, trackGas: boolean): void {
  normalizeImportedCylinderDepths(dive);
  for (const cylinder of dive.cylinders) {
    if (trackGas) cylinder.start = cylinder.end = cylinder.workingpressure;
    cylinder.gasUsed = 0;
    cylinder.decoGasUsed = 0;
  }
}

/** Fills in the type the preferences name, if they do. */
export function fillDefaultCylinder(dive: Dive, cylinder: Cylinder): void {
  const info = prefs.defaultCylinder === '' ? undefined : tankInfos.get(prefs.defaultCylinder);
  if (!info) return;
  cylinder.description = info.name;
  if (info.ml) {
    cylinder.size = info.ml;
    cylinder.workingpressure = info.bar * 1000;
  } else {
    cylinder.workingpressure = psiToMbar(info.psi);
    if (info.psi) {
      cylinder.size = lrint((cuftToL(info.cuft) * 1000) / barToAtm(psiToBar(info.psi)));
    }
  }
  cylinder.depth = gasMod(dive, cylinder.gasmix, lrint(prefs.modpO2 * 1000.0), 1);
}

export function defaultCylinder(dive: Dive): Cylinder {
  const cylinder = new Cylinder();
  fillDefaultCylinder(dive, cylinder);
  return cylinder;
}

export function createNewCylinder(dive: Dive): Cylinder {
  const cylinder = defaultCylinder(dive);
  cylinder.start = cylinder.workingpressure;
  return cylinder;
}

/** For a dive that has no cylinder. */
export function addDefaultCylinder(dive: Dive): void {
  if (dive.cylinders.length > 0) return;
  let cylinder: Cylinder;
  if (prefs.defaultCylinder !== '') {
    cylinder = createNewCylinder(dive);
  } else {
    // Roughly an AL80.
    cylinder = new Cylinder();
    cylinder.description = 'unknown';
    cylinder.size = 11100;
    cylinder.workingpressure = 207000;
  }
  dive.cylinders.push(cylinder);
  resetCylinders(dive, false);
}

// --- Showing and renumbering --------------------------------------------------------

/**
 * For cylinderRenumber(): what the index of each of `count` cylinders becomes when the n-th is
 * removed. -1 for the removed one.
 */
export const getCylinderMapForRemove = (count: number, n: number): number[] =>
  Array.from({ length: count }, (_, i) => (i < n ? i : i === n ? -1 : i - 1));

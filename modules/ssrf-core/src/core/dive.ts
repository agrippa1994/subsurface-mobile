// AI-generated (Claude)
// Port of core/dive.cpp: what one dive can tell, the fixup after its data changed, and the
// merging of two dives. Left out are copying parts of a dive in the desktop's planner, its
// guesses of a setpoint, and the gas loop, which is in event.ts.

import {
  addEventToDc,
  cloneDiveComputer,
  cloneEvent,
  dcTotaltime,
  fakeDc,
  fixupDcDuration,
  fixupDcSampleSensors,
  getTankSensorIds,
  isDcManuallyAddedDive,
  isDcPlanner,
  matchOneDc,
  sameIgnoringCase,
  usedPressureSlots,
} from './divecomputer';
import {
  addCylinderDescription,
  cloneCylinder,
  cylinderAt,
  findBestGasmixMatch,
  isOc,
  sameWeightsystem,
} from './equipment';
import { reportError } from './errors';
import { createEvent, DivemodeLoop, GasmixLoop, isDivemodechange, isGaschange } from './event';
import {
  DiveMode,
  GASMIX_AIR,
  type GasMix,
  gasmixIsAir,
  getHe,
  getO2,
  sameGasmix,
  sanitizeGasmix,
} from './gas';
import {
  Cylinder,
  CylinderUse,
  Dive,
  type DiveComputer,
  type DiveEvent,
  diveGetUniqId,
  SampleEvent,
  SURFACE_THRESHOLD,
  type TankSensorMapping,
  type WeightSystem,
} from './model';
import { compareStrings, idiv, interpolate, lrint, toInt } from './numeric';
import { prefs } from './prefs';
import { MAX_O2_SENSORS, MAX_SENSORS, NO_SENSOR, SampleTable } from './samples';
import { taglistMerge } from './tag';
import {
  ATM_MBAR,
  barToAtm,
  FRESHWATER_SALINITY,
  mbarToAtm,
  mbarToPsi,
  mlToCuft,
  N2_IN_AIR,
  O2_IN_AIR,
  SEAWATER_SALINITY,
} from './units';

/** For the user. What files have is DIVEMODE_TEXT in event.ts. */
export const divemodeTextUi = ['Open circuit', 'CCR', 'pSCR', 'Freedive'];

/** mbar. Who uses less of a cylinder has not used it. */
const SOME_GAS = 5000;

// --- Copies ---------------------------------------------------------------------------

/**
 * A copy that can be changed without the original changing. It has the same id, trip and dive
 * site, but these do not know of it.
 */
export function cloneDive(d: Dive): Dive {
  return Object.assign(cloneWithoutComputers(d), {
    dcs: d.dcs.map((dc) => cloneDiveComputer(dc)),
  });
}

function cloneWithoutComputers(d: Dive): Dive {
  const copy = Object.assign(Object.create(Dive.prototype) as Dive, d);
  copy.cylinders = d.cylinders.map(cloneCylinder);
  copy.weightsystems = d.weightsystems.map(cloneWeightsystem);
  copy.tags = d.tags.slice();
  copy.pictures = d.pictures.map((picture) => ({ ...picture }));
  return copy;
}

const cloneWeightsystem = (ws: WeightSystem): WeightSystem =>
  Object.assign(Object.create(Object.getPrototypeOf(ws) as object) as WeightSystem, ws);

/** A copy of its own id, with the given computer as the first one. */
export function cloneMakeFirstDc(d: Dive, index: number): Dive {
  const copy = cloneDive(d);
  copy.id = diveGetUniqId();
  copy.dcs.unshift(...copy.dcs.splice(index, 1));
  return copy;
}

// --- Cylinders ------------------------------------------------------------------------

/** The first cylinder of that use, -1 for none. */
export const getCylinderIdxByUse = (d: Dive, use: CylinderUse): number =>
  d.cylinders.findIndex((cylinder) => cylinder.cylinderUse === use);

/** Air for an index that does not exist. That one must not be written into. */
export const getCylinder = (d: Dive, index: number): Cylinder => cylinderAt(d.cylinders, index);

export function getOrCreateCylinder(d: Dive, index: number): Cylinder {
  if (index < 0) throw new RangeError(`invalid cylinder ${index}`);
  while (index >= d.cylinders.length) d.cylinders.push(new Cylinder());
  return d.cylinders[index];
}

/** The odd format of a gas switch: percent, helium in the high half. */
const getLibdivecomputerGasmixValue = (mix: GasMix): number =>
  idiv(getO2(mix) + 5, 10) + (idiv(getHe(mix) + 5, 10) << 16);

export function createGasSwitchEvent(d: Dive, seconds: number, index: number): DiveEvent {
  const mix = getCylinder(d, index).gasmix;
  const type = getHe(mix) ? SampleEvent.GASCHANGE2 : SampleEvent.GASCHANGE;
  const event = createEvent(seconds, type, 0, getLibdivecomputerGasmixValue(mix), 'gaschange');
  event.gasIndex = index;
  event.gasMix = mix;
  return event;
}

export function addGasSwitchEvent(d: Dive, dc: DiveComputer, seconds: number, index: number): void {
  // The planner uses the index after the last one for the time at the surface.
  if (index < 0 || index > d.cylinders.length) {
    reportError(`Unknown cylinder index: ${index}`);
    return;
  }
  addEventToDc(dc, createGasSwitchEvent(d, seconds, index));
}

export function getGasmixFromEvent(
  d: Dive,
  event: DiveEvent,
  dc: DiveComputer,
): [GasMix, DiveMode] {
  if (!isGaschange(event)) return [GASMIX_AIR, dc.divemode];
  const index = event.gasIndex;
  if (index >= 0 && index <= d.cylinders.length) {
    const cylinder = getCylinder(d, index);
    return [cylinder.gasmix, getEffectiveDivemode(dc, cylinder)];
  }
  return [event.gasMix, dc.divemode];
}

/** The cylinder of a gas switch. By the gas if it does not say. */
export function getCylinderIndex(d: Dive, event: DiveEvent, dc: DiveComputer): number {
  if (event.gasIndex >= 0) return event.gasIndex;
  const best = findBestGasmixMatch(getGasmixFromEvent(d, event, dc)[0], d.cylinders);
  return best < 0 ? 0 : best;
}

export function isCylinderUseAppropriate(
  dc: DiveComputer,
  cylinder: Cylinder,
  allowNonUsable: boolean,
): boolean {
  switch (cylinder.cylinderUse) {
    case CylinderUse.OC_GAS:
    case CylinderUse.TRAVEL_OC:
      return dc.divemode !== DiveMode.FREEDIVE;
    case CylinderUse.OXYGEN:
      return allowNonUsable && dc.divemode === DiveMode.CCR;
    case CylinderUse.DILUENT:
      return dc.divemode === DiveMode.CCR;
    case CylinderUse.NOT_USED:
      return allowNonUsable;
    default:
      return false;
  }
}

/** Who breathes from an open circuit cylinder on a CCR dive has bailed out. */
export function getEffectiveDivemode(dc: DiveComputer, cylinder: Cylinder): DiveMode {
  return dc.divemode === DiveMode.CCR && isOc(cylinder) ? DiveMode.OC : dc.divemode;
}

/** The dive mode, cylinder index and gas at a time. The loops are for times in rising order. */
export function getDiveStatusAt(
  d: Dive,
  dc: DiveComputer,
  seconds: number,
  loopMode: DivemodeLoop = new DivemodeLoop(dc),
  loopGas: GasmixLoop = new GasmixLoop(d, dc),
): [DiveMode, number, GasMix] {
  const [divemode, divemodeTime] = loopMode.at(seconds);
  const [index, gasmixTime] = loopGas.cylinderIndexAt(seconds);
  if (index === -1) {
    return [gasmixTime >= divemodeTime ? DiveMode.OC : divemode, index, GASMIX_AIR];
  }
  const cylinder = getCylinder(d, index);
  return [
    gasmixTime >= divemodeTime ? getEffectiveDivemode(dc, cylinder) : divemode,
    index,
    cylinder.gasmix,
  ];
}

/** At the time of a switch it is the new gas. */
export const getGasmixAtTime = (d: Dive, dc: DiveComputer, time: number): GasMix =>
  new GasmixLoop(d, dc).at(time)[0];

export function hasGaschangeEvent(d: Dive, dc: DiveComputer, index: number): boolean {
  const loop = new GasmixLoop(d, dc);
  while (loop.hasNext()) {
    if (loop.nextCylinderIndex()[0] === index) return true;
  }
  return false;
}

export function isCylinderUsed(d: Dive, index: number): boolean {
  if (index < 0 || index >= d.cylinders.length) return false;
  const cylinder = d.cylinders[index];
  if (cylinder.start - cylinder.end > SOME_GAS) return true;
  if (cylinder.sampleStart - cylinder.sampleEnd > SOME_GAS) return true;
  return d.dcs.some(
    (dc) =>
      hasGaschangeEvent(d, dc, index) ||
      (dc.divemode === DiveMode.CCR && index === getCylinderIdxByUse(d, CylinderUse.OXYGEN)),
  );
}

// --- The computers -------------------------------------------------------------------

/** Never null: an index past the last starts over. */
export const getDc = (d: Dive, nr: number): DiveComputer => d.dcs[Math.max(0, nr) % d.dcs.length];

export const numberOfComputers = (d: Dive): number => d.dcs.length;

export const isPlanned = (d: Dive): boolean => d.dcs.some(isDcPlanner);

export const isLogged = (d: Dive): boolean => d.dcs.some((dc) => !isDcPlanner(dc));

/** A dive that was only planned has none that was there. Of a logged one a plan counts too. */
const computersThere = (d: Dive): DiveComputer[] => (isLogged(d) ? d.dcs : []);

/** The rounded average of what is known, 0 if nothing is. */
function average(dcs: DiveComputer[], value: (dc: DiveComputer) => number): number {
  let sum = 0;
  let count = 0;
  for (const dc of dcs) {
    const one = value(dc);
    if (one) {
      sum += one;
      count += 1;
    }
  }
  return count ? idiv(sum + idiv(count, 2), count) : 0;
}

export const calculateSurfacePressure = (d: Dive): number =>
  average(computersThere(d), (dc) => dc.surfacePressure);

/** The surface pressure, 0 if it is only the one of the computers. */
export const unFixupSurfacePressure = (d: Dive): number =>
  d.surfacePressure === calculateSurfacePressure(d) ? 0 : d.surfacePressure;

export const dcWatertemp = (d: Dive): number => average(d.dcs, (dc) => dc.watertemp);
export const dcAirtemp = (d: Dive): number => average(d.dcs, (dc) => dc.airtemp);

/** s from the start until the diver was out of the water for good. */
export function totaltime(d: Dive): number {
  let time = d.duration;
  for (const dc of computersThere(d)) time = Math.max(time, dcTotaltime(dc));
  return time;
}

export const endtime = (d: Dive): number => d.when + totaltime(d);

// --- Fixup ----------------------------------------------------------------------------

// A dive computer may know its maximum and the like better than its samples do. So what it
// says stays unless it is clearly different: by more than 1 m, or 1 K.
const clearlyDifferent = (old: number, now: number): boolean =>
  now !== 0 && Math.abs(old - now) > 1000;

/** Names a cylinder like "AL80" if it has the size and pressure of a standard one. */
function matchStandardCylinder(cylinder: Cylinder): void {
  if (cylinder.description !== '' || !cylinder.workingpressure || !cylinder.size) return;
  const bar = cylinder.workingpressure / 1000.0;
  const cuft = lrint(mlToCuft(cylinder.size) * barToAtm(bar));
  const psi = lrint(mbarToPsi(cylinder.workingpressure));
  if ((psi >= 2300 && psi <= 2500) || (psi >= 2600 && psi <= 2700)) {
    cylinder.description = `LP${cuft}`;
  } else if (psi >= 2900 && psi <= 3100) {
    cylinder.description = `AL${cuft}`;
  } else if (psi >= 3400 && psi <= 3500) {
    cylinder.description = `HP${cuft}`;
  } else if (psi >= 3700 && psi <= 3850) {
    cylinder.description = `HP${cuft}+`;
  }
}

function updateMinMaxTemperatures(d: Dive, temperature: number): void {
  if (!temperature) return;
  if (!d.maxtemp || temperature > d.maxtemp) d.maxtemp = temperature;
  if (!d.mintemp || temperature < d.mintemp) d.mintemp = temperature;
}

/** The depth at a sample without one, between its neighbours. */
function interpolateDepth(
  samples: SampleTable,
  index: number,
  lastdepth: number,
  lasttime: number,
  now: number,
): number {
  for (let i = index; i < samples.length; i += 1) {
    const depth = samples.depth.get(i);
    if (depth >= 0) {
      const nexttime = samples.time.get(i);
      return interpolate(lastdepth, depth, now - lasttime, nexttime - lasttime);
    }
  }
  return interpolate(lastdepth, lastdepth, now - lasttime, now - lasttime);
}

function fixupDcDepths(d: Dive, dc: DiveComputer): void {
  const { samples } = dc;
  const { length, time: times, depth: depths, cns } = samples;
  let maxdepth = dc.maxdepth;
  let lasttime = 0;
  let lastdepth = 0;
  for (let i = 0; i < length; i += 1) {
    const time = times.get(i);
    let depth = depths.get(i);
    if (depth < 0 && i + 2 < length) {
      depth = interpolateDepth(samples, i, lastdepth, lasttime, time);
      depths.set(i, depth);
    }
    if (depth > SURFACE_THRESHOLD && depth > maxdepth) maxdepth = depth;
    lastdepth = depth;
    lasttime = time;
  }
  if (cns.used) {
    for (let i = 0; i < length; i += 1) d.maxcns = Math.max(d.maxcns, cns.get(i));
  }

  if (clearlyDifferent(dc.maxdepth, maxdepth)) dc.maxdepth = maxdepth;
  if ((!isLogged(d) || !isDcPlanner(dc)) && maxdepth > d.maxdepth) d.maxdepth = maxdepth;
}

/** Zeros at the start are a computer that had not worked it out yet. */
function fixupDcNdl(dc: DiveComputer): void {
  const { length, ndl } = dc.samples;
  for (let i = 0; i < length && ndl.get(i) === 0; i += 1) ndl.set(i, -1);
}

/** Also removes temperatures that are the same as the one before. */
function fixupDcTemp(d: Dive, dc: DiveComputer): void {
  const { length, temperature } = dc.samples;
  let mintemp = 0;
  let lasttemp = 0;
  for (let i = 0; temperature.used && i < length; i += 1) {
    const temp = temperature.get(i);
    if (!temp) continue;
    if (lasttemp === temp) {
      temperature.set(i, 0);
      continue;
    }
    lasttemp = temp;
    if (!mintemp || temp < mintemp) mintemp = temp;
    updateMinMaxTemperatures(d, temp);
  }
  if (clearlyDifferent(dc.watertemp, mintemp)) dc.watertemp = mintemp;
  updateMinMaxTemperatures(d, dc.watertemp);
}

/** Finds the cylinder of a gas switch. False if it is of none of the dive's. */
function validateGaschange(d: Dive, event: DiveEvent): boolean {
  if (gasmixIsAir(event.gasMix)) event.gasMix = GASMIX_AIR;
  if (event.gasIndex >= 0) return true;

  let use: CylinderUse | null = null;
  if (event.flags === 1) {
    use = CylinderUse.OC_GAS;
    if (event.value === DiveMode.CCR) use = CylinderUse.DILUENT;
    else if (event.value === DiveMode.FREEDIVE) use = CylinderUse.NOT_USED;
  }
  const index = findBestGasmixMatch(event.gasMix, d.cylinders, use);
  if (index < 0) return false;

  event.flags = 0;
  event.gasIndex = index;
  event.gasMix = d.cylinders[index].gasmix;
  event.value = getLibdivecomputerGasmixValue(event.gasMix);
  if (getHe(event.gasMix)) event.type = SampleEvent.GASCHANGE2;
  return true;
}

function fixupDcGasswitch(d: Dive, dc: DiveComputer): void {
  dc.events = dc.events.filter((event) => !isGaschange(event) || validateGaschange(d, event));
}

/** `std::unique`: drops what is equal to the one right before. */
const withoutRepeats = <T>(items: T[], same: (a: T, b: T) => boolean): T[] => {
  const kept: T[] = [];
  for (const item of items) {
    if (kept.length === 0 || !same(kept[kept.length - 1], item)) kept.push(item);
  }
  return kept;
};

function fixupSensorMappings(d: Dive, dc: DiveComputer): void {
  const mappings = dc.tankSensorMappings;
  const count = d.cylinders.length;
  if (mappings.length === 0) {
    // A file without mappings means: each sensor is on the cylinder of its number.
    dc.tankSensorMappings = getTankSensorIds(dc)
      .filter((id) => id >= 0 && id < count)
      .map((id) => ({ sensorId: id, cylinderIndex: id }));
    return;
  }
  // This one says that no sensor is on any cylinder, and has to stay.
  if (mappings.length === 1 && mappings[0].sensorId === NO_SENSOR) return;

  const ids = getTankSensorIds(dc);
  const valid = mappings.filter(
    ({ sensorId, cylinderIndex }) =>
      ids.includes(sensorId) && cylinderIndex >= 0 && cylinderIndex < count,
  );
  dc.tankSensorMappings = withoutRepeats(
    withoutRepeats(valid, (a, b) => a.sensorId === b.sensorId),
    (a, b) => a.cylinderIndex === b.cylinderIndex,
  );
}

/** Removes pressures that are the same as the one before in their slot. */
function simplifyDcPressures(dc: DiveComputer): void {
  const { samples } = dc;
  for (const slot of usedPressureSlots(samples)) {
    const pressures = samples.pressure[slot];
    const sensors = samples.sensor[slot];
    let lastSensor = slot === 0 ? NO_SENSOR : 0;
    let lastPressure = 0;
    for (let i = 0; i < samples.length; i += 1) {
      const pressure = pressures.get(i);
      const sensor = sensors.get(i);
      if (sensor === lastSensor && pressure === lastPressure) pressures.set(i, 0);
      lastSensor = sensor;
      lastPressure = pressure;
    }
  }
}

/**
 * The pressures a cylinder started and ended with, from the samples under water. At the
 * surface it may still be cooling down, or already be shut.
 */
function fixupDivePressures(d: Dive, dc: DiveComputer): void {
  const { samples } = dc;
  const slots = usedPressureSlots(samples);
  if (slots.length === 0) return;

  const visit = (index: number, set: (cylinder: Cylinder, pressure: number) => void): void => {
    if (samples.depth.get(index) < SURFACE_THRESHOLD) return;
    for (const slot of slots) {
      const pressure = samples.pressure[slot].get(index);
      if (!pressure) continue;
      const sensor = samples.sensor[slot].get(index);
      for (const mapping of dc.tankSensorMappings) {
        if (mapping.sensorId !== sensor) continue;
        const cylinder = d.cylinders[mapping.cylinderIndex];
        if (cylinder) set(cylinder, pressure);
        break;
      }
    }
  };
  for (let i = 0; i < samples.length; i += 1) {
    visit(i, (cylinder, pressure) => {
      if (!cylinder.sampleStart) cylinder.sampleStart = pressure;
    });
  }
  for (let i = samples.length - 1; i >= 0; i -= 1) {
    visit(i, (cylinder, pressure) => {
      if (!cylinder.sampleEnd) cylinder.sampleEnd = pressure;
    });
  }
  simplifyDcPressures(dc);
}

/**
 * Drops events that repeat one of less than 61 seconds before, and switches to a mode that
 * the gas already says.
 */
function fixupDcEvents(d: Dive, dc: DiveComputer): void {
  const { events } = dc;
  // C++ collects indices here and erases them last to first as if they were sorted, which
  // they are not always. It then removes the wrong event.
  const dropped = new Set<DiveEvent>();
  let currentDivemode = dc.divemode;
  let currentCylinder = getCylinder(d, 0);
  for (let i = 0; i < events.length; i += 1) {
    const event = events[i];
    if (event.name === 'bookmark' || event.name === 'heading') continue;

    const gaschange = isGaschange(event);
    if (gaschange && event.gasIndex >= 0) {
      currentCylinder = getCylinder(d, event.gasIndex);
      currentDivemode = getEffectiveDivemode(dc, currentCylinder);
    } else if (isDivemodechange(event)) {
      const allowed =
        (dc.divemode === DiveMode.CCR && prefs.allowOcGasAsDiluent && isOc(currentCylinder)) ||
        dc.divemode === DiveMode.PSCR;
      if (!allowed) {
        dropped.add(event);
        continue;
      }
      currentDivemode = event.value;
    }

    for (let j = i - 1; j > 0; j -= 1) {
      const prev = events[j];
      if (event.time - prev.time > 60) break;
      if (dropped.has(prev)) continue;
      if (event.time - prev.time <= 10 && gaschange && isDivemodechange(prev)) {
        if (prev.value !== currentDivemode) currentDivemode = prev.value;
        else dropped.add(prev);
      }
      if (!gaschange && prev.name === event.name && prev.flags === event.flags) {
        dropped.add(event);
        break;
      }
    }
  }
  if (dropped.size > 0) dc.events = events.filter((event) => !dropped.has(event));
}

/** Counts the oxygen sensors of a rebreather that does not tell. */
function fixupNoO2sensors(dc: DiveComputer): void {
  if (dc.noO2sensors !== 0) return;
  if (dc.divemode !== DiveMode.CCR && dc.divemode !== DiveMode.PSCR) return;
  const { samples } = dc;
  const sensors = samples.o2sensor.slice(0, MAX_O2_SENSORS).filter((sensor) => sensor.used);
  for (let i = 0; i < samples.length && dc.noO2sensors < sensors.length; i += 1) {
    let count = 0;
    for (const sensor of sensors) if (sensor.get(i)) count += 1;
    if (count > dc.noO2sensors) dc.noO2sensors = count;
  }
}

/** Reports a dive that has no cylinder it can have been made with. */
export function checkDcCylinderUse(d: Dive, dc: DiveComputer): void {
  const { divemode } = dc;
  const oc = divemode === DiveMode.OC;
  const ccr = divemode === DiveMode.CCR;
  if (!oc && !ccr && divemode !== DiveMode.PSCR) return;
  if (oc && d.cylinders.length === 0) return;
  const suits = (cylinder: Cylinder): boolean =>
    ccr ? cylinder.cylinderUse === CylinderUse.DILUENT : isOc(cylinder);
  if (d.cylinders.some(suits)) return;
  const mode = oc ? 'open circuit' : ccr ? 'CCR' : 'PSCR';
  const gas = oc ? 'open circuit' : ccr ? 'diluent' : 'drive gas';
  reportError(
    `Dive: ${d.number >>> 0}, dive computer: ${dc.model}: ${mode} dive, but no ${gas} cylinder ` +
      'found. Please add or select the correct cylinder use.',
  );
}

function fixupDiveDc(d: Dive, dc: DiveComputer): void {
  fixupDcDuration(dc);
  fixupDcDepths(d, dc);
  fixupDcNdl(dc);
  fixupDcTemp(d, dc);
  fixupDcGasswitch(d, dc);
  fixupDcSampleSensors(dc);
  fixupSensorMappings(d, dc);
  fixupDivePressures(d, dc);
  fixupDcEvents(d, dc);
  fixupNoO2sensors(dc);
  checkDcCylinderUse(d, dc);
  if (dc.samples.length === 0) fakeDc(dc);
}

/** What was typed in and what the samples say is the same within half a bar: rounding. */
const sameRoundedPressure = (a: number, b: number): boolean => Math.abs(a - b) <= 500;

/**
 * Brings what the dive says of itself in line with its computers and their samples. Use
 * fixupDive() of divelist.ts, which goes on with what depends on the dives before.
 */
export function fixupDiveSelf(d: Dive): void {
  for (const cylinder of d.cylinders) {
    cylinder.gasmix = sanitizeGasmix(cylinder.gasmix);
    matchStandardCylinder(cylinder);
  }
  d.maxcns = d.cns;
  updateMinMaxTemperatures(d, d.watertemp);

  for (const dc of d.dcs) fixupDiveDc(d, dc);

  const dcs = computersThere(d);
  for (const dc of dcs) {
    if (dc.salinity && dc.salinity < 500) dc.salinity += FRESHWATER_SALINITY;
  }
  d.salinity = average(dcs, (dc) => dc.salinity) || d.salinity;
  if (!d.surfacePressure) d.surfacePressure = calculateSurfacePressure(d);
  d.meandepth = average(dcs, (dc) => dc.meandepth) || d.meandepth;
  // For this one a plan counts only if it is all there is.
  const logged = isLogged(d);
  d.duration = d.dcs.reduce(
    (longest, dc) => (logged && isDcPlanner(dc) ? longest : Math.max(longest, dc.duration)),
    0,
  );
  if (!d.watertemp) d.watertemp = dcWatertemp(d);
  if (!d.airtemp) d.airtemp = dcAirtemp(d);

  for (const cylinder of d.cylinders) {
    addCylinderDescription(cylinder);
    if (
      !cylinder.startPressureIsExplicit &&
      sameRoundedPressure(cylinder.sampleStart, cylinder.start)
    ) {
      cylinder.start = 0;
    }
    if (sameRoundedPressure(cylinder.sampleEnd, cylinder.end)) cylinder.end = 0;
  }
}

// --- Renumbering cylinders ---------------------------------------------------------------

/**
 * What a cylinder becomes, by its index: -1 if it is removed. A sensor that is no cylinder's
 * number is not in the map, and keeps its id. (C++ reads past the end of the map for it.)
 */
type CylinderMap = readonly number[];

const mapSensor = (map: CylinderMap, sensor: number): number =>
  sensor < map.length ? map[sensor] : sensor;

/**
 * Renumbers the sensors of sample `index`. One that is removed takes the sensor and pressure
 * of sample `previous`, or none if that is below 0.
 */
function sensorsRenumber(
  samples: SampleTable,
  index: number,
  previous: number,
  map: CylinderMap,
): void {
  for (let slot = 0; slot < MAX_SENSORS; slot += 1) {
    const sensor = samples.sensor[slot];
    const pressure = samples.pressure[slot];
    const old = sensor.get(index);
    const now = old === NO_SENSOR ? NO_SENSOR : mapSensor(map, old);
    if (now !== NO_SENSOR) {
      sensor.set(index, now);
    } else {
      sensor.set(index, previous < 0 ? 0 : sensor.get(previous));
      pressure.set(index, previous < 0 ? 0 : pressure.get(previous));
    }
  }
}

function eventRenumber(event: DiveEvent, map: CylinderMap): void {
  if (!isGaschange(event) || event.gasIndex < 0) return;
  // For a cylinder that the dive does not have, C++ reads past the end of the map. What it
  // finds there is 0, and upstream's reference files have that.
  event.gasIndex = map[event.gasIndex] ?? 0;
}

/**
 * The dive starts with cylinder 0. If that one became another, there has to be a gas switch to
 * it at the start, unless there is one within the first 30 seconds anyway.
 */
function addInitialGaschange(d: Dive, dc: DiveComputer, offset: number, index: number): void {
  const loop = new GasmixLoop(d, dc);
  while (loop.hasNext()) {
    const time = loop.next()[1];
    if (time > offset + 30) break;
    if (time > offset) return;
  }
  addGasSwitchEvent(d, dc, offset, index);
}

function dcCylinderRenumber(d: Dive, dc: DiveComputer, map: CylinderMap): void {
  dc.tankSensorMappings = dc.tankSensorMappings
    .map((mapping) => mapMapping(mapping, map))
    .filter(({ sensorId, cylinderIndex }) => sensorId === NO_SENSOR || cylinderIndex >= 0);
  for (const event of dc.events) eventRenumber(event, map);
  if (map[0] > 0) addInitialGaschange(d, dc, 0, map[0]);
}

const mapMapping = (
  { sensorId, cylinderIndex }: TankSensorMapping,
  map: CylinderMap,
): TankSensorMapping => ({
  sensorId,
  cylinderIndex: sensorId === NO_SENSOR ? cylinderIndex : (map[cylinderIndex] ?? -1),
});

/** Once cylinders were added or removed: changes the indices in all computers. */
export function cylinderRenumber(d: Dive, map: CylinderMap): void {
  for (const dc of d.dcs) dcCylinderRenumber(d, dc, map);
}

/**
 * The mappings as a file has them. None if each sensor is on the cylinder of its number, and
 * one without a sensor if none is on any.
 */
export function getTankSensorMappingsForStorage(d: Dive, dc: DiveComputer): TankSensorMapping[] {
  const ids = getTankSensorIds(dc);
  const mappings = dc.tankSensorMappings;
  const count = d.cylinders.length;
  if (mappings.length === 0 && count > 0 && ids.length > 0) {
    return [{ sensorId: NO_SENSOR, cylinderIndex: 0 }];
  }
  if (mappings.some((mapping) => mapping.sensorId !== mapping.cylinderIndex)) return mappings;
  const unmapped = ids.some(
    (id) => id >= 0 && id < count && !mappings.some((mapping) => mapping.sensorId === id),
  );
  return unmapped ? mappings : [];
}

// --- Merging two dives ---------------------------------------------------------------------

/**
 * Adds a sample of another table, `offset` seconds later. If it comes a while after the last
 * one and that one was shallow, the diver was at the surface in between.
 */
function mergeOneSample(
  samples: SampleTable,
  source: SampleTable,
  index: number,
  offset: number,
): number {
  const time = source.time.get(index) + offset;
  const last = samples.length - 1;
  if (last >= 0) {
    const lastTime = samples.time.get(last);
    if (time > lastTime + 60 && samples.depth.get(last) < 5000) {
      for (const at of [lastTime + 20, time - 20]) {
        const surface = samples.append();
        samples.time.set(surface, at);
        samples.bearing.set(surface, samples.bearing.get(last));
        samples.ndl.set(surface, samples.ndl.get(last));
      }
    }
  }
  const added = samples.appendFrom(source, index);
  samples.time.set(added, time);
  return added;
}

/** Puts the samples of both into `res`. Those of `b` are `offset` seconds later. */
function mergeSamples(
  res: DiveComputer,
  a: DiveComputer,
  b: DiveComputer,
  mapA: CylinderMap,
  mapB: CylinderMap,
  offset: number,
): void {
  if (offset < 0) {
    mergeSamples(res, b, a, mapB, mapA, -offset);
    return;
  }
  const as = a.samples;
  const bs = b.samples;
  const { samples } = res;
  const add = (source: SampleTable, index: number, by: number, map: CylinderMap): void => {
    const added = mergeOneSample(samples, source, index, by);
    sensorsRenumber(samples, added, added - 1, map);
  };
  let i = 0;
  let j = 0;
  while (i < as.length || j < bs.length) {
    const at = i < as.length ? as.time.get(i) : Infinity;
    const bt = j < bs.length ? bs.time.get(j) + offset : Infinity;
    if (at < bt) {
      add(as, i, 0, mapA);
      i += 1;
    } else if (at > bt) {
      add(bs, j, offset, mapB);
      j += 1;
    } else {
      const both = new SampleTable();
      both.appendFrom(bs, j);
      sensorsRenumber(both, 0, -1, mapB);
      takeFromSample(both, as, i, mapA);
      mergeOneSample(samples, both, 0, offset);
      i += 1;
      j += 1;
    }
  }
}

const MERGED_FIELDS = [
  'depth',
  'temperature',
  'cns',
  'setpoint',
  'ndl',
  'stoptime',
  'stopdepth',
  'inDeco',
] as const;

/** Writes what sample `index` of `a` knows over the one sample in `sample`. */
function takeFromSample(
  sample: SampleTable,
  a: SampleTable,
  index: number,
  map: CylinderMap,
): void {
  for (const field of MERGED_FIELDS) {
    const value = a[field].get(index);
    if (value) sample[field].set(0, value);
  }
  for (let slot = 0; slot < MAX_SENSORS; slot += 1) {
    const old = a.sensor[slot].get(index);
    if (old === NO_SENSOR) continue;
    const sensor = mapSensor(map, old);
    if (sensor < 0) continue;
    const pressure = a.pressure[slot].get(index);
    if (pressure) sample.pressure[slot].set(0, pressure);
    if (old) sample.sensor[slot].set(0, sensor);
  }
}

/** With two sensors on what is now one cylinder, that of the earlier part comes last. */
function mergeTankSensorMappings(
  a: DiveComputer,
  b: DiveComputer,
  mapA: CylinderMap,
  mapB: CylinderMap,
  offset: number,
): TankSensorMapping[] {
  if (offset < 0) return mergeTankSensorMappings(b, a, mapB, mapA, -offset);
  const merged = [
    ...b.tankSensorMappings.map((mapping) => mapMapping(mapping, mapB)),
    ...a.tankSensorMappings.map((mapping) => mapMapping(mapping, mapA)),
  ];
  // The one that says that there is none is needed only once.
  const none = merged.find((mapping) => mapping.sensorId === NO_SENSOR);
  return merged.filter((mapping) => mapping.sensorId !== NO_SENSOR || mapping === none);
}

function mergeText(a: string, b: string, separator: string): string {
  if (a === '') return b;
  return b === '' || a === b ? a : a + separator + b;
}

const compareEvents = (a: DiveEvent, b: DiveEvent, offset: number): number =>
  a.time - (b.time + offset) ||
  a.type - b.type ||
  a.flags - b.flags ||
  a.value - b.value ||
  compareStrings(a.name, b.name);

const sameGas = (a: DiveEvent, b: DiveEvent): boolean =>
  a.type === b.type &&
  a.flags === b.flags &&
  a.value === b.value &&
  a.name === b.name &&
  sameGasmix(a.gasMix, b.gasMix);

/** Puts the events of both into `res`. Those of `b` are `offset` seconds later. */
function mergeEvents(
  d: Dive,
  res: DiveComputer,
  a: DiveComputer,
  b: DiveComputer,
  mapA: CylinderMap,
  mapB: CylinderMap,
  offset: number,
): void {
  if (offset < 0) {
    mergeEvents(d, res, b, a, mapB, mapA, -offset);
    return;
  }
  let lastGas: DiveEvent | null = null;
  let i = 0;
  let j = 0;
  while (i < a.events.length || j < b.events.length) {
    let order: number;
    if (j === b.events.length) order = -1;
    else if (i === a.events.length) order = 1;
    else order = compareEvents(a.events[i], b.events[j], offset);
    if (order === 0) {
      i += 1;
      continue;
    }
    const fromA = order < 0;
    const pick = fromA ? a.events[i] : b.events[j];
    if (fromA) i += 1;
    else j += 1;

    if (isGaschange(pick)) {
      if (lastGas && sameGas(pick, lastGas)) continue;
      lastGas = pick;
    }
    const event = cloneEvent(pick);
    if (!fromA) event.time += offset;
    eventRenumber(event, fromA ? mapA : mapB);
    res.events.push(event);
  }

  if (mapA[0] > 0) addInitialGaschange(d, res, 0, mapA[0]);
  if (mapB[0] > 0) addInitialGaschange(d, res, offset, mapB[0]);
}

const pdiff = (a: number, b: number): boolean => a !== 0 && b !== 0 && a !== b;

/** The cylinder of `cylinders` that is free and could be the same one. -1 for none. */
function matchCylinder(cylinder: Cylinder, cylinders: Cylinder[], free: boolean[]): number {
  return cylinders.findIndex(
    (target, i) =>
      free[i] &&
      sameGasmix(cylinder.gasmix, target.gasmix) &&
      cylinder.cylinderUse === target.cylinderUse &&
      !pdiff(cylinder.start, target.start) &&
      !pdiff(cylinder.end, target.end),
  );
}

/**
 * Of pressures typed in. Where only one dive has one, the other gives what its samples say,
 * or the merged dive would have only half of it.
 */
function mergePressures(
  a: number,
  sampleA: number,
  b: number,
  sampleB: number,
  pick: (a: number, b: number) => number,
): number {
  if (!a && !b) return 0;
  const one = a || sampleA;
  const other = b || sampleB;
  return pick(one || other, other || one);
}

function mergeOneCylinder(a: Cylinder, b: Cylinder): void {
  a.size = a.size || b.size;
  a.workingpressure = a.workingpressure || b.workingpressure;
  a.description = a.description || b.description;
  a.start = mergePressures(a.start, a.sampleStart, b.start, b.sampleStart, Math.max);
  a.end = mergePressures(a.end, a.sampleEnd, b.end, b.sampleEnd, Math.min);
  a.gasUsed += b.gasUsed;
  a.decoGasUsed += b.decoGasUsed;
  a.bestmixO2 = a.bestmixO2 && b.bestmixO2;
  a.bestmixHe = a.bestmixHe && b.bestmixHe;
}

const cylinderHasData = (c: Cylinder): boolean =>
  c.description !== '' ||
  [
    c.size,
    c.workingpressure,
    c.gasmix.o2,
    c.gasmix.he,
    c.start,
    c.end,
    c.sampleStart,
    c.sampleEnd,
    c.gasUsed,
    c.decoGasUsed,
  ].some((value) => value !== 0);

const cylinderInUse = (d: Dive, index: number): boolean =>
  isCylinderUsed(d, index) || prefs.includeUnusedTanks || cylinderHasData(d.cylinders[index]);

/**
 * The cylinders of `a` that are in use, and those of `b` that do not match one of them. Also
 * what the cylinders of each dive became. A map is never empty.
 */
function mergeCylinders(a: Dive, b: Dive): [Cylinder[], CylinderMap, CylinderMap] {
  const merged: Cylinder[] = [];
  const mapA: number[] = a.cylinders.length ? a.cylinders.map(() => -1) : [0];
  const mapB: number[] = b.cylinders.length ? b.cylinders.map(() => -1) : [0];

  a.cylinders.forEach((cylinder, i) => {
    if (cylinderInUse(a, i)) mapA[i] = merged.push(cloneCylinder(cylinder)) - 1;
  });
  const free = merged.map(() => true);
  b.cylinders.forEach((cylinder, i) => {
    if (!cylinderInUse(b, i)) return;
    const match = matchCylinder(cylinder, merged, free);
    if (match < 0) {
      mapB[i] = merged.push(cloneCylinder(cylinder)) - 1;
    } else {
      mapB[i] = match;
      mergeOneCylinder(merged[match], cylinder);
      free[match] = false;
    }
  });
  return [merged, mapA, mapB];
}

/** The weights of `a`, and those of `b` that `a` has not as many of. */
function mergeWeightsystems(a: WeightSystem[], b: WeightSystem[]): WeightSystem[] {
  const left = b.slice();
  for (const ws of a) {
    const match = left.findIndex((other) => sameWeightsystem(other, ws));
    if (match >= 0) left.splice(match, 1);
  }
  return [...a, ...left].map(cloneWeightsystem);
}

/** The air temperature, 0 if it is only the one of the computers. */
const unFixupAirtemp = (d: Dive): number => (d.airtemp === dcAirtemp(d) ? 0 : d.airtemp);

/** Differs by less than `expected`, or by less than a tenth. */
function similar(a: number, b: number, expected: number): boolean {
  if (!a && !b) return true;
  if (!a || !b) return false;
  const difference = Math.abs(a - b);
  return difference < expected || difference * 10 < Math.max(a, b);
}

/** 1 if a computer says it is the same dive, -1 if one says it is not, 0 if none knows. */
function matchDcDive(a: Dive, b: Dive): number {
  for (const dc1 of a.dcs) {
    for (const dc2 of b.dcs) {
      const match = matchOneDc(dc1, dc2);
      if (match) return match;
    }
  }
  return 0;
}

/**
 * Whether the two look like the same dive, downloaded twice or from two computers. Their
 * clocks can differ. Who wants dives merged that look different has to say so.
 */
export function likelySame(a: Dive, b: Dive): boolean {
  if (isDcManuallyAddedDive(a.dcs[0]) || isDcManuallyAddedDive(b.dcs[0])) return false;
  if (
    !similar(a.maxdepth, b.maxdepth, 1000) ||
    (a.meandepth && b.meandepth && !similar(a.meandepth, b.meandepth, 1000)) ||
    !a.duration ||
    !b.duration ||
    !similar(a.duration, b.duration, 5 * 60)
  ) {
    return false;
  }
  if (matchDcDive(a, b) > 0) return true;
  const fuzz = Math.max(idiv(Math.max(a.duration, b.duration), 2), 60);
  return a.when <= b.when + fuzz && a.when >= b.when - fuzz;
}

function sameSamples(a: SampleTable, b: SampleTable): boolean {
  if (a.length !== b.length) return false;
  const columns = (s: SampleTable) => [s.time, s.depth, s.temperature, s.pressure[0], s.sensor[0]];
  const ofB = columns(b);
  return columns(a).every((column, c) => {
    if (!column.used && !ofB[c].used) return true;
    for (let i = 0; i < a.length; i += 1) if (column.get(i) !== ofB[c].get(i)) return false;
    return true;
  });
}

function sameDc(a: DiveComputer, b: DiveComputer): boolean {
  const match = matchOneDc(a, b);
  if (match) return match > 0;
  if (a.when && b.when && a.when !== b.when) return false;
  return (
    sameSamples(a.samples, b.samples) &&
    a.events.length === b.events.length &&
    a.events.every((event, i) => compareEvents(event, b.events[i], 0) === 0)
  );
}

function mightBeSameDevice(a: DiveComputer, b: DiveComputer): boolean {
  if (a.model === '' || b.model === '') return true;
  if (!sameIgnoringCase(a.model, b.model)) return false;
  return !a.deviceid || !b.deviceid || a.deviceid === b.deviceid;
}

/** With `preferDownloaded`, whatever might be an old version of the first computer goes. */
function withoutRedundantDcs(dcs: DiveComputer[], preferDownloaded: boolean): DiveComputer[] {
  const kept = dcs.slice();
  for (let i = 0; i < kept.length; i += 1) {
    for (let j = kept.length - 1; j > i; j -= 1) {
      if (
        sameDc(kept[i], kept[j]) ||
        (i === 0 && preferDownloaded && mightBeSameDevice(kept[i], kept[j]))
      ) {
        kept.splice(j, 1);
      }
    }
  }
  return kept;
}

/**
 * One dive after the other, from the same computer: each computer of `a` goes on with the
 * data of the one of `b` that matches it.
 */
function interleaveDiveComputers(
  res: Dive,
  a: Dive,
  b: Dive,
  mapA: CylinderMap,
  mapB: CylinderMap,
): void {
  res.dcs = [];
  for (const dc of a.dcs) {
    const match = b.dcs.find((other) => mightBeSameDevice(dc, other));
    // C++ also takes the samples and events from a computer that only the first dive has, and
    // the merged dive then has a made up profile for it.
    const merged = cloneDiveComputer(dc, match === undefined);
    res.dcs.push(merged);
    if (!match) {
      dcCylinderRenumber(res, merged, mapA);
      continue;
    }
    const offset = match.when - dc.when;
    mergeEvents(res, merged, dc, match, mapA, mapB, offset);
    mergeSamples(merged, dc, match, mapA, mapB, offset);
    for (const data of match.extraData) {
      if (!dc.extraData.some((own) => own.key === data.key && own.value === data.value)) {
        merged.extraData.push({ ...data });
      }
    }
    merged.tankSensorMappings = mergeTankSensorMappings(dc, match, mapA, mapB, offset);
    if (offset > 0) merged.diveid = match.diveid;
  }
}

/** The computers of both dives. One without a model is an old import, and goes for a new one. */
function joinDiveComputers(
  res: Dive,
  a: Dive,
  b: Dive,
  mapA: CylinderMap,
  mapB: CylinderMap,
  preferDownloaded: boolean,
): void {
  const ofA = a.dcs[0].model !== '';
  const ofB = b.dcs[0].model !== '';
  res.dcs = [];
  const copy = (d: Dive, map: CylinderMap): void => {
    for (const dc of d.dcs) {
      const copied = cloneDiveComputer(dc);
      res.dcs.push(copied);
      dcCylinderRenumber(res, copied, map);
    }
  };
  if (ofA || !ofB) copy(a, mapA);
  if (ofB || !ofA) copy(b, mapB);
  if (ofA === ofB) res.dcs = withoutRedundantDcs(res.dcs, preferDownloaded);
}

/**
 * A new dive of both. `offset` is how many seconds `b` is later, if they are two parts of one
 * dive, or 0. Before a fixup, and without a dive site.
 */
export function createMergedDive(
  a: Dive,
  b: Dive,
  offset: number,
  preferDownloaded: boolean,
): Dive {
  const res = new Dive();
  // The same dive from two computers is not one that went on.
  const parts = offset !== 0 && !likelySame(a, b);

  res.when = preferDownloaded ? b.when : a.when;
  res.selected = a.selected || b.selected;
  res.notes = mergeText(a.notes, b.notes, '\n--\n');
  res.buddy = mergeText(a.buddy, b.buddy, ', ');
  res.diveguide = mergeText(a.diveguide, b.diveguide, ', ');
  res.rating = Math.max(a.rating, b.rating);
  res.suit = mergeText(a.suit, b.suit, ', ');
  res.number = Math.max(a.number, b.number);
  res.visibility = a.visibility || b.visibility;
  res.wavesize = a.wavesize || b.wavesize;
  res.current = a.current || b.current;
  res.surge = a.surge || b.surge;
  res.chill = a.chill || b.chill;
  res.pictures = (a.pictures.length ? a : b).pictures.map((picture) => ({ ...picture }));
  res.tags = taglistMerge(a.tags, b.tags);
  const [cylinders, mapA, mapB] = mergeCylinders(a, b);
  res.cylinders = cylinders;
  res.weightsystems = mergeWeightsystems(a.weightsystems, b.weightsystems);
  res.airtemp = unFixupAirtemp(a) || unFixupAirtemp(b);
  res.watertemp = a.watertemp || b.watertemp;
  if (preferDownloaded) {
    joinDiveComputers(res, b, a, mapB, mapA, true);
  } else if (parts && mightBeSameDevice(a.dcs[0], b.dcs[0])) {
    interleaveDiveComputers(res, a, b, mapA, mapB);
  } else {
    joinDiveComputers(res, a, b, mapA, mapB, false);
  }
  return res;
}

// --- Depth and pressure ----------------------------------------------------------------

/**
 * mbar. That of the first computer, for a downloaded or planned dive. The one of the dive for
 * one added by hand, and if the computer does not know.
 */
export function getSurfacePressure(d: Dive): number {
  const dc = d.dcs[0];
  const pressure = (isDcManuallyAddedDive(dc) ? 0 : dc.surfacePressure) || d.surfacePressure;
  return pressure > 0 ? pressure : ATM_MBAR;
}

/** The salinity depths are calculated with: 0 if it is not known. */
const waterSalinity = (d: Dive): number =>
  isDcManuallyAddedDive(d.dcs[0]) ? d.userSalinity : d.dcs[0].salinity;

/** mbar per mm */
const salinityToSpecificWeight = (salinity: number): number => (salinity * 0.981) / 100000.0;

/** mm to mbar, not rounded. */
export function depthToMbarf(d: Dive, depth: number): number {
  let salinity = waterSalinity(d) || SEAWATER_SALINITY;
  if (salinity < 500) salinity += FRESHWATER_SALINITY;
  return getSurfacePressure(d) + depth * salinityToSpecificWeight(salinity);
}

export const depthToMbar = (d: Dive, depth: number): number => lrint(depthToMbarf(d, depth));
export const depthToBar = (d: Dive, depth: number): number => depthToMbar(d, depth) / 1000.0;
export const depthToAtm = (d: Dive, depth: number): number => mbarToAtm(depthToMbar(d, depth));

/** From the pressure of the water alone. */
export const relMbarToDepth = (d: Dive, mbar: number): number =>
  lrint(mbar / salinityToSpecificWeight(waterSalinity(d) || SEAWATER_SALINITY));

export const mbarToDepth = (d: Dive, mbar: number): number =>
  relMbarToDepth(d, mbar - getSurfacePressure(d));

/**
 * mm. The maximum operating depth, in multiples of `roundto`. Rounded down, which is safer,
 * but up from 0.9 so that oxygen is fine at 6 m.
 */
export function gasMod(d: Dive, mix: GasMix, po2Limit: number, roundto: number): number {
  const depth = mbarToDepth(d, idiv(po2Limit * 1000, getO2(mix)));
  return toInt(depth / roundto + 0.1) * roundto;
}

/** Permille, in whole percent. The most oxygen that can be breathed at a depth. */
export function bestO2(d: Dive, depth: number, inPlanner: boolean): number {
  const po2 = inPlanner ? prefs.bottompo2 : toInt(prefs.modpO2 * 1000.0);
  return Math.min(idiv(po2 * 100, depthToMbar(d, depth)) * 10, 1000);
}

/** Permille. The least helium that keeps narcosis below the limit of the preferences. */
export function bestHe(d: Dive, depth: number, o2narcotic: boolean, fo2: number): number {
  const pnarcotic = depthToMbar(d, prefs.bestmixend);
  const ambient = depthToMbar(d, depth);
  const fhe = o2narcotic
    ? (100 - idiv(100 * pnarcotic, ambient)) * 10
    : 1000 - fo2 - idiv(N2_IN_AIR * pnarcotic, ambient);
  return Math.max(fhe, 0);
}

// --- The rest --------------------------------------------------------------------------

export const getLocation = (d: Dive): string => d.diveSite?.name ?? '';

/** Permille */
export type MaximalGas = { o2: number; he: number; o2max: number };

/**
 * The richest gas of the dive, by which dives are also sorted: helium beats nitrox, nitrox
 * beats air. `o2` is the least oxygen in it. All 0 for air.
 */
export function getMaximalGas(d: Dive): MaximalGas {
  let maxo2 = -1;
  let maxhe = -1;
  let mino2 = 1000;
  d.cylinders.forEach((cylinder, i) => {
    const o2 = getO2(cylinder.gasmix);
    const he = getHe(cylinder.gasmix);
    if (!isCylinderUsed(d, i)) return;
    if (cylinder.cylinderUse === CylinderUse.OXYGEN) return;
    if (cylinder.cylinderUse === CylinderUse.NOT_USED) return;
    if (o2 > maxo2) maxo2 = o2;
    if (o2 < mino2 && maxhe <= 0) mino2 = o2;
    if (he > maxhe) {
      maxhe = he;
      mino2 = o2;
    }
  });
  const onlyAir = !maxhe && maxo2 === O2_IN_AIR && mino2 === maxo2;
  const nothing = maxo2 === -1 && maxhe === -1 && mino2 === 1000;
  if (onlyAir || nothing) return { o2: 0, he: maxhe, o2max: 0 };
  return { o2: mino2, he: maxhe, o2max: maxo2 };
}

/** g */
export const totalWeight = (d: Dive): number =>
  d.weightsystems.reduce((sum, ws) => sum + ws.weight, 0);

// AI-generated (Claude)
// Port of core/divelist.cpp: the table of dives, sorted by compDives(), and what a dive is
// only with the ones before it: CNS, decompression, splitting and merging.

import {
  addSegment,
  clearDeco,
  clearVpmbState,
  DecoState,
  surfaceGradientFactor,
  tissueToleranceCalc,
} from './deco';
import {
  cloneDive,
  createMergedDive,
  depthToAtm,
  depthToBar,
  depthToMbar,
  endtime,
  fixupDiveSelf,
  getDiveStatusAt,
  getGasmixAtTime,
  getSurfacePressure,
  isCylinderUsed,
  likelySame,
  totaltime,
} from './dive';
import { isDcPlanner } from './divecomputer';
import { clearLog } from './divelog';
import { hasGpsLocation, isEmpty } from './divesite';
import { gasVolume, resetTankInfoTable } from './equipment';
import { DivemodeLoop, GasmixLoop, isDivemodechange } from './event';
import { DiveMode, GASMIX_AIR, type GasMix, getO2, pscrO2 } from './gas';
import {
  CylinderUse,
  Dive,
  DiveComputer,
  diveGetUniqId,
  type DiveTrip,
  state,
  SURFACE_THRESHOLD,
} from './model';
import { compareStrings, idiv, interpolate, lowerBound, lrint } from './numeric';
import { CcrPo2Loop } from './po2';
import { prefs } from './prefs';
import { MAX_O2_SENSORS, type SampleTable } from './samples';
import { selectSingleDive } from './selection';
import { date } from './trip';
import { keepTissues, restoreTissues } from './tissue-cache';
import { type Location } from './units';

// --- The table -----------------------------------------------------------------------

function compDcs(a: Dive, b: Dive): number {
  const count = Math.min(a.dcs.length, b.dcs.length);
  for (let i = 0; i < count; i += 1) {
    const order = compareStrings(a.dcs[i].model, b.dcs[i].model);
    if (order) return order;
  }
  return a.dcs.length - b.dcs.length;
}

/**
 * The order of the dives: by time, then those of a trip first, then by trip, number, computers
 * and id. Who changes one of these of a dive in the table sorts it anew. 0 is only for a dive
 * and itself, or a copy of the same id.
 */
export function compDives(a: Dive, b: Dive): number {
  if (a === b) return 0;
  if (a.when !== b.when) return a.when - b.when;
  if (a.divetrip !== b.divetrip) {
    if (!b.divetrip) return -1;
    if (!a.divetrip) return 1;
    const order = date(a.divetrip) - date(b.divetrip);
    if (order) return order;
  }
  return a.number - b.number || compDcs(a, b) || a.id - b.id;
}

export const diveLessThan = (a: Dive, b: Dive): boolean => compDives(a, b) < 0;

/** `dive_table::sort()` */
export const sortDiveTable = (dives: Dive[]): void => {
  dives.sort(compDives);
};

/** The index of this very dive, -1 if it is not in the table. */
export function getIdx(dives: Dive[], dive: Dive): number {
  const index = getInsertionIndex(dives, dive);
  return dives[index] === dive ? index : dives.indexOf(dive);
}

/** Where putDive() would put the dive. */
export const getInsertionIndex = (dives: Dive[], dive: Dive): number =>
  lowerBound(dives, (other) => compDives(other, dive));

/** Adds in its place, which it returns. */
export function putDive(dives: Dive[], dive: Dive): number {
  const index = getInsertionIndex(dives, dive);
  dives.splice(index, 0, dive);
  return index;
}

/** Takes the dive out. Returns the index it had, -1 if it was not there. */
export function pullDive(dives: Dive[], dive: Dive): number {
  const index = getIdx(dives, dive);
  if (index >= 0) dives.splice(index, 1);
  return index;
}

export const getByUniqId = (dives: Dive[], id: number): Dive | null =>
  dives.find((dive) => dive.id === id) ?? null;

/** Adds a dive that was just read. */
export function recordDive(dives: Dive[], dive: Dive): number {
  fixupDive(dives, dive);
  return putDive(dives, dive);
}

/** Adds a dive that is complete. It is hidden until the filter has seen it. */
export function registerDive(dives: Dive[], dive: Dive): Dive {
  dive.hiddenByFilter = true;
  putDive(dives, dive);
  return dive;
}

/** Empties the process's log. */
export function clearDiveFileData(): void {
  selectSingleDive(null);
  clearLog(state.log);
  resetTankInfoTable();
}

/**
 * The number a dive gets that is about to be added at `index`: the next one at the end of the
 * log, unless the last dive has none. 0 elsewhere.
 */
export function getDiveNrAtIdx(dives: Dive[], index: number): number {
  if (index < dives.length) return 0;
  for (let i = dives.length - 1; i >= 0; i -= 1) {
    if (!dives[i].invalid) return dives[i].number ? dives[i].number + 1 : 0;
  }
  return 1;
}

/** Whether the table has the dive of that id of a dive computer. */
export const hasDive = (dives: Dive[], deviceid: number, diveid: number): boolean =>
  dives.some((d) => d.dcs.some((dc) => dc.deviceid === deviceid && dc.diveid === diveid));

/** Whether the dive shares time with another one, of any trip. It needs not be in the table. */
export function overlapsOtherDive(dives: Dive[], dive: Dive): boolean {
  const start = dive.when;
  const end = endtime(dive);
  for (const other of dives) {
    if (other === dive) continue;
    if (other.when === start) return true;
    if (other.when >= end) return false;
    if (endtime(other) > start) return true;
  }
  return false;
}

// --- Fixup ----------------------------------------------------------------------------

/**
 * To be called after any change of a dive: works out everything that follows from its data. The
 * dive needs not be in the table.
 */
export function fixupDive(dives: Dive[], dive: Dive): void {
  fixupDiveSelf(dive);
  updateCylinderRelatedInfo(dives, dive);
}

/** Also takes anew from the samples what fixupDive() only fills in if it is missing. */
function forceFixupDive(dives: Dive[], dive: Dive): void {
  const dc = dive.dcs[0];
  const { watertemp } = dc;
  const { mintemp, maxtemp, duration } = dive;
  const pressures = dive.cylinders.map(({ start, end }) => ({ start, end }));

  dive.maxdepth = 0;
  dc.maxdepth = 0;
  dive.watertemp = 0;
  dc.watertemp = 0;
  dive.duration = 0;
  dive.maxtemp = 0;
  dive.mintemp = 0;
  for (const cylinder of dive.cylinders) {
    cylinder.start = 0;
    cylinder.end = 0;
  }

  fixupDive(dives, dive);

  dive.watertemp = dive.watertemp || watertemp;
  dc.watertemp = dc.watertemp || watertemp;
  dive.maxtemp = dive.maxtemp || maxtemp;
  dive.mintemp = dive.mintemp || mintemp;
  dive.duration = dive.duration || duration;
  dive.cylinders.forEach((cylinder, i) => {
    cylinder.start = cylinder.start || pressures[i].start;
    cylinder.end = cylinder.end || pressures[i].end;
  });
}

/** The SAC, OTU and CNS. */
export function updateCylinderRelatedInfo(dives: Dive[], dive: Dive): void {
  dive.sac = calculateSac(dive);
  const exposure = oxygenExposure(dive);
  dive.otu = lrint(exposure.otu);
  // Otherwise a dive computer has tracked it.
  if (dive.maxcns === 0) dive.maxcns = calculateCns(dives, dive, exposure.cns);
}

// --- Oxygen ----------------------------------------------------------------------------

/**
 * getDiveStatusAt() for times in rising order. Asks anew only past an event that changes the
 * status: most dives have none, and this is asked for every sample of the log.
 */
class StatusLoop {
  divemode: DiveMode = DiveMode.OC;
  gasmix: GasMix = GASMIX_AIR;
  private readonly loopGas: GasmixLoop;
  private readonly loopMode: DivemodeLoop;
  private readonly changes: number[];
  private nextChange = -Infinity;

  constructor(
    private readonly dive: Dive,
    private readonly dc: DiveComputer,
  ) {
    this.loopGas = new GasmixLoop(dive, dc);
    this.loopMode = new DivemodeLoop(dc);
    this.changes = dc.events
      .filter((event) => event.name === 'gaschange' || isDivemodechange(event))
      .map((event) => event.time);
  }

  moveTo(time: number): void {
    if (time < this.nextChange) return;
    const { dive, dc, loopMode, loopGas, changes } = this;
    const [divemode, , gasmix] = getDiveStatusAt(dive, dc, time, loopMode, loopGas);
    this.divemode = divemode;
    this.gasmix = gasmix;
    this.nextChange = Infinity;
    for (const change of changes) {
      if (change > time && change < this.nextChange) this.nextChange = change;
    }
  }
}

/** Whether any sample has the reading of a cell, whatever the computer says it has. */
function hasAnyCellData({ samples }: DiveComputer): boolean {
  for (let k = 0; k < MAX_O2_SENSORS; k += 1) {
    const sensor = samples.o2sensor[k];
    if (!sensor.used) continue;
    for (let i = 0; i < samples.length; i += 1) if (sensor.get(i)) return true;
  }
  return false;
}

/**
 * The pO2 by the cells of a rebreather, voted as the profile does it. Null if the computer has
 * no cells to go by.
 */
function cellReader(
  dive: Dive,
  dc: DiveComputer,
): { at: (index: number) => number; anyAt: (index: number) => boolean } | null {
  if (dc.divemode === DiveMode.OC || !hasAnyCellData(dc)) return null;
  // Some computers say that they have no cells and give readings all the same. These are
  // looked at through a stand-in that has all of them.
  const standIn = new DiveComputer();
  standIn.divemode = dc.divemode;
  standIn.noO2sensors =
    dc.divemode === DiveMode.CCR && dc.noO2sensors === 0 ? MAX_O2_SENSORS : dc.noO2sensors;
  const loop = new CcrPo2Loop(standIn);
  if (!loop.usesSensors()) return null;

  const { samples } = dc;
  const readings = new Int32Array(MAX_O2_SENSORS);
  const count = Math.min(standIn.noO2sensors, MAX_O2_SENSORS);
  return {
    at: (index) => {
      for (let k = 0; k < MAX_O2_SENSORS; k += 1) readings[k] = samples.o2sensor[k].get(index);
      return loop.next(
        readings,
        samples.setpoint.get(index),
        depthToMbar(dive, samples.depth.get(index)),
      );
    },
    anyAt: (index) => {
      for (let k = 0; k < count; k += 1) if (samples.o2sensor[k].get(index)) return true;
      return false;
    },
  };
}

/**
 * The OTU and the percent of CNS of one dive by its first computer, not rounded.
 *
 * Both follow Erik Baker's "Oxygen Toxicity Calculations". The OTU are a continuous
 * approximation of third order of his equation 2. Of the CNS each segment between two samples
 * adds its time by the longest exposure at its mean pO2, for which two lines were fitted to
 * the logarithm of the NOAA table.
 */
function oxygenExposure(dive: Dive): { otu: number; cns: number } {
  const dc = dive.dcs[0];
  const { samples } = dc;
  let otu = 0.0;
  let cns = 0.0;
  if (samples.length < 2) return { otu, cns };

  const status = new StatusLoop(dive, dc);
  const cells = cellReader(dive, dc);
  // The cells carry forward their last reading, so each sample is asked for once, in order.
  let po2End = cells ? cells.at(0) : 0;
  let depth = samples.depth.get(0);
  let ambient = depthToMbar(dive, depth);

  for (let i = 1; i < samples.length; i += 1) {
    const start = samples.time.get(i - 1);
    let t = samples.time.get(i) - start;
    const previousAmbient = ambient;
    if (samples.depth.get(i) !== depth) {
      depth = samples.depth.get(i);
      ambient = depthToMbar(dive, depth);
    }
    status.moveTo(start);
    const { divemode, gasmix } = status;

    let po2i: number;
    let po2f: number;
    /** The mean */
    let po2: number;
    if (cells && (divemode !== DiveMode.OC || cells.anyAt(i))) {
      // Who has bailed out to open circuit with cells that are silent does not breathe what
      // they read last.
      po2i = po2End;
      po2f = cells.at(i);
      po2 = idiv(po2f + po2i, 2);
    } else if (divemode === DiveMode.CCR) {
      const setpoint = samples.setpoint.get(i - 1);
      po2i = Math.min(setpoint, previousAmbient);
      po2f = Math.min(setpoint, ambient);
      po2 = po2i;
    } else {
      if (dc.divemode === DiveMode.PSCR) {
        po2i = pscrO2(previousAmbient / 1000.0, gasmix);
        po2f = pscrO2(ambient / 1000.0, getGasmixAtTime(dive, dc, samples.time.get(i)));
      } else {
        const o2 = getO2(gasmix);
        po2i = lrint(o2 * (previousAmbient / 1000.0));
        po2f = lrint(o2 * (ambient / 1000.0));
      }
      po2 = idiv(po2i + po2f, 2);
    }
    po2End = po2f;

    // Neither counts below 500 mbar.
    if (po2 > 500) {
      const rate =
        po2 <= 1500 ? Math.exp(-11.7853 + 0.00193873 * po2) : Math.exp(-23.6349 + 0.00980829 * po2);
      cns += t * rate * 100.0;
    }
    if (po2i > 500 || po2f > 500) {
      if (po2i <= 500) {
        t = idiv(t * (po2f - 500), po2f - po2i);
        po2i = 501;
      } else if (po2f <= 500) {
        t = idiv(t * (po2i - 500), po2i - po2f);
        po2f = 501;
      }
      const pm = (po2f + po2i) / 1000.0 - 1.0;
      otu +=
        (t / 60.0) *
        Math.pow(pm, 5.0 / 6.0) *
        (1.0 - (5.0 * (po2f - po2i) * (po2f - po2i)) / 216000000.0 / (pm * pm));
    }
  }
  return { otu, cns };
}

/** From an index near a dive of `when`, goes to that of the first dive of that time. */
function firstIndexOfTime(dives: Dive[], from: number, when: number): number {
  let index = from;
  while (index < dives.length - 1 && dives[index].when <= when) index += 1;
  while (index > 0 && dives[index - 1].when >= when) index -= 1;
  return index;
}

/**
 * The dives that matter to `dive`, in order: back to the first time without a dive for `gap`
 * seconds. Of a dive in a trip, only the others of that trip.
 */
function previousDives(dives: Dive[], dive: Dive, gap: number): Dive[] {
  const own = getIdx(dives, dive);
  const otherTrip = (other: Dive): boolean =>
    dive.divetrip !== null && other.divetrip !== dive.divetrip;

  let lastStart = dive.when;
  let i = firstIndexOfTime(dives, own < 0 ? dives.length : own, dive.when) - 1;
  for (; i >= 0; i -= 1) {
    const previous = dives[i];
    if (i === own || otherTrip(previous)) continue;
    if (previous.when >= dive.when || endtime(previous) + gap < lastStart) break;
    lastStart = previous.when;
  }

  const found: Dive[] = [];
  for (i += 1; i < dives.length; i += 1) {
    const previous = dives[i];
    if (i === own || otherTrip(previous)) continue;
    if (previous.when >= dive.when) break;
    found.push(previous);
  }
  return found;
}

/** Percent, with what is left from the dives before. Also sets `dive.cns`. */
function calculateCns(dives: Dive[], dive: Dive, ofDive: number): number {
  if (dive.cns) return dive.cns;

  // It halves every 90 minutes at the surface.
  const decay = (from: number, to: number): number => Math.pow(2, (to - from) / (90.0 * 60.0));
  let cns = 0.0;
  let lastEndtime = 0;
  for (const previous of previousDives(dives, dive, 12 * 60 * 60)) {
    if (lastEndtime) cns /= decay(lastEndtime, previous.when);
    cns += oxygenExposure(previous).cns;
    lastEndtime = endtime(previous);
  }
  if (lastEndtime) cns /= decay(lastEndtime, dive.when);
  // A nonsense pO2 in a file makes a number that no integer holds. C++ then also has -1.
  const percent = lrint(cns + ofDive);
  dive.cns = percent <= 0x7fffffff ? percent : -1;
  return dive.cns;
}

// --- Gas ---------------------------------------------------------------------------------

/** Litres at the surface. 0 if it is not known of all cylinders. */
function calculateAiruse(dive: Dive): number {
  // For a rebreather it makes no sense.
  if (dive.dcs[0].divemode === DiveMode.CCR) return 0;
  let airuse = 0;
  for (let i = 0; i < dive.cylinders.length; i += 1) {
    const cylinder = dive.cylinders[i];
    if (cylinder.cylinderUse === CylinderUse.NOT_USED) continue;
    const start = cylinder.start || cylinder.sampleStart;
    const end = cylinder.end || cylinder.sampleEnd;
    if (!end || start <= end) {
      if (isCylinderUsed(dive, i)) return 0;
      continue;
    }
    airuse += gasVolume(cylinder, start) - gasVolume(cylinder, end);
  }
  return airuse / 1000.0;
}

/** ml per minute at the surface, by the first computer. */
function calculateSac(dive: Dive): number {
  const { duration, meandepth } = dive.dcs[0];
  const airuse = calculateAiruse(dive);
  if (!airuse || !duration || !meandepth) return 0;
  const pressure = depthToAtm(dive, meandepth);
  const sac = ((airuse / pressure) * 60) / duration;
  return lrint(sac * 1000);
}

// --- Decompression -----------------------------------------------------------------------

/** Puts the tissues through a dive, second by second, by its first computer. */
function addDiveToDeco(ds: DecoState, dive: Dive, inPlanner: boolean): void {
  const dc = dive.dcs[0];
  const { samples } = dc;
  // The time after this is added as time at the surface by the caller. Computers go on
  // recording for a while there.
  const endTime = totaltime(dive);
  const status = new StatusLoop(dive, dc);
  const loopPo2 = new CcrPo2Loop(dc);
  const sensors = loopPo2.usesSensors() && dc.noO2sensors > 0;
  const readings = new Int32Array(MAX_O2_SENSORS);

  for (let i = 1; i < samples.length; i += 1) {
    const t0 = samples.time.get(i - 1);
    const t1 = samples.time.get(i);
    if (t0 >= endTime) break;
    const depth0 = samples.depth.get(i - 1);
    const depth1 = samples.depth.get(i);

    let ccpo2 = samples.setpoint.get(i);
    if (sensors) {
      for (let k = 0; k < MAX_O2_SENSORS; k += 1) readings[k] = samples.o2sensor[k].get(i);
      ccpo2 = loopPo2.next(readings, ccpo2, depthToMbar(dive, depth1));
    }

    const until = Math.min(t1, endTime);
    for (let j = t0; j < until; j += 1) {
      const depth = interpolate(depth0, depth1, j - t0, t1 - t0);
      status.moveTo(j);
      const { divemode, gasmix } = status;
      addSegment(ds, depthToBar(dive, depth), gasmix, 1, ccpo2, divemode, dive.sac, inPlanner);
    }
  }
}

/**
 * Brings a new `ds` to the start of `dive`, with the dives before it until there is one that
 * ended 48 hours before the next. Returns the seconds at the surface before the dive, 48 hours
 * if there is none before, and below 0 if dives overlap.
 */
export function initDecompression(
  dives: Dive[],
  ds: DecoState,
  dive: Dive | null,
  inPlanner: boolean,
): number {
  if (!dive) return 0;
  let surfaceTime = 48 * 60 * 60;
  let lastEndtime: number | undefined;
  /** The time at the surface until `next`. */
  const toSurface = (next: Dive): void => {
    const pressure = getSurfacePressure(next) / 1000.0;
    if (lastEndtime === undefined) {
      clearDeco(ds, pressure, inPlanner);
      return;
    }
    surfaceTime = next.when - lastEndtime;
    if (surfaceTime < 0) return;
    const { decosac } = prefs;
    addSegment(ds, pressure, GASMIX_AIR, surfaceTime, 0, DiveMode.OC, decosac, inPlanner);
  };

  const before = previousDives(dives, dive, 48 * 60 * 60);
  const known = restoreTissues(ds, before, inPlanner);
  if (known > 0) lastEndtime = endtime(before[known - 1]);
  for (let i = known; i < before.length; i += 1) {
    const previous = before[i];
    toSurface(previous);
    if (surfaceTime < 0) return surfaceTime;
    addDiveToDeco(ds, previous, inPlanner);
    lastEndtime = endtime(previous);
    clearVpmbState(ds);
    keepTissues(ds, before, i + 1, inPlanner);
  }
  toSurface(dive);
  if (surfaceTime < 0) return surfaceTime;

  // Not for the result: it sets the coefficients of the tissues.
  tissueToleranceCalc(ds, dive, getSurfacePressure(dive) / 1000.0, inPlanner);
  return surfaceTime;
}

/**
 * The gradient factor the diver has at the surface right after the dive, in percent. Undefined
 * if it cannot be told: without samples up to the end, or if dives overlap.
 */
export function endSurfaceGf(dives: Dive[], dive: Dive): number | undefined {
  const { samples } = dive.dcs[0];
  if (samples.length === 0) return undefined;
  // Another computer has recorded for longer.
  if (samples.time.get(samples.length - 1) < totaltime(dive)) return undefined;
  if (overlapsOtherDive(dives, dive)) return undefined;

  const ds = new DecoState();
  if (initDecompression(dives, ds, dive, false) < 0) return undefined;
  addDiveToDeco(ds, dive, false);
  const pressure = getSurfacePressure(dive) / 1000.0;
  tissueToleranceCalc(ds, dive, pressure, false);
  return surfaceGradientFactor(ds, pressure);
}

// --- Splitting -----------------------------------------------------------------------------

/** Two dives for one, not in any table or trip. Null if it cannot be split like this. */
export type SplitDives = [Dive, Dive] | null;

function copyWithoutTrip(dive: Dive): Dive {
  const copy = cloneDive(dive);
  copy.id = diveGetUniqId();
  copy.divetrip = null;
  return copy;
}

/** The dive without computer `num`, and one with only that. */
export function splitDivecomputer(dives: Dive[], dive: Dive, num: number): SplitDives {
  if (num < 0 || num >= dive.dcs.length || dive.dcs.length < 2) return null;
  const others = copyWithoutTrip(dive);
  const one = copyWithoutTrip(dive);
  one.dcs = others.dcs.splice(num, 1);
  fixupDive(dives, others);
  fixupDive(dives, one);
  return [others, one];
}

/** The index of the first sample at or after `time`. */
function firstSampleAt({ length, time: times }: SampleTable, time: number): number {
  let index = 0;
  while (index < length && times.get(index) < time) index += 1;
  return index;
}

/** The first dive gets the samples of the first computer before `a`, the second those from `b`. */
function splitDiveAt(dives: Dive[], dive: Dive, a: number, b: number): SplitDives {
  const index = getIdx(dives, dive);
  if (index < 0) return null;
  // At least 3 samples for each.
  if (a < 3 || b + 4 > dive.dcs[0].samples.length) return null;

  const d1 = copyWithoutTrip(dive);
  const d2 = copyWithoutTrip(dive);
  // The second one stays selected, so that it can be split further.
  d1.selected = false;

  const t = dive.dcs[0].samples.time.get(b);
  d2.when += t;
  dive.dcs.forEach(({ samples }, i) => {
    const dc1 = d1.dcs[i];
    const dc2 = d2.dcs[i];
    const cut = firstSampleAt(samples, t);
    dc1.samples = samples.slice(0, i === 0 ? a : cut);
    dc2.samples = samples.slice(i === 0 ? b : cut);
    dc2.when += t;
    const { length, time } = dc2.samples;
    for (let j = 0; j < length; j += 1) time.set(j, time.get(j) - t);

    const firstEvent = lowerBound(dc1.events, (event) => event.time - t);
    dc1.events.length = firstEvent;
    dc2.events.splice(0, firstEvent);
    for (const event of dc2.events) event.time -= t;
  });

  forceFixupDive(dives, d1);
  forceFixupDive(dives, d2);

  // At the end of the log the second one gets the next number, elsewhere none.
  d2.number = d2.number && index === dives.length - 1 ? d2.number + 1 : 0;
  return [d1, d2];
}

/**
 * Splits where the diver was at the surface for a minute, or 10 seconds for a freedive, by the
 * first computer. So it undoes the merging of two dives.
 */
export function splitDive(dives: Dive[], dive: Dive): SplitDives {
  const { samples, divemode } = dive.dcs[0];
  const { length, time, depth } = samples;
  const threshold = divemode === DiveMode.FREEDIVE ? 10 : 60;
  let atSurface = true;
  let surfaceStart = 0;
  for (let i = 1; i < length; i += 1) {
    const surfaceSample = depth.get(i) < SURFACE_THRESHOLD;
    if (atSurface === surfaceSample) continue;
    atSurface = surfaceSample;
    if (atSurface) {
      surfaceStart = i;
      continue;
    }
    if (surfaceStart === 0 || time.get(i - 1) - time.get(surfaceStart) < threshold) continue;
    return splitDiveAt(dives, dive, surfaceStart, i - 1);
  }
  return null;
}

// --- Merging -------------------------------------------------------------------------------

/** The trip for the merged dive: one that the user made, and that says more. */
function getPreferredTrip(a: Dive, b: Dive): DiveTrip | null {
  const tripA = a.divetrip;
  const tripB = b.divetrip;
  if (!tripA) return tripB;
  if (!tripB) return tripA;
  if (tripA.autogen !== tripB.autogen) return tripA.autogen ? tripB : tripA;
  if (tripA.location === '') return tripB;
  if (tripB.location === '') return tripA;
  if (tripA.notes === '') return tripB;
  if (tripB.notes === '') return tripA;
  return a.when < b.when ? tripA : tripB;
}

/**
 * A new dive of two. Either two parts of a dive by one computer, `offset` seconds apart, or one
 * dive by two computers, with an offset of 0. On an import `a` is the dive of the log and `b`
 * the new one, which wins with `preferDownloaded`. The merged dive has a dive site, which does
 * not know of it yet.
 */
export function mergeTwoDives(
  dives: Dive[],
  a: Dive,
  b: Dive,
  offset: number,
  preferDownloaded: boolean,
): Dive {
  const [first, second] = isDcPlanner(a.dcs[0]) ? [b, a] : [a, b];
  const merged = createMergedDive(first, second, offset, preferDownloaded);
  merged.cns = 0;
  merged.maxcns = 0;
  merged.selected = false;
  const site = first.diveSite;
  merged.diveSite = site && !isEmpty(site) ? site : second.diveSite;
  fixupDive(dives, merged);
  return merged;
}

/** `dive_table::merge_dives()`. The merged dive is not in the table, its trip or site yet. */
export function mergeDiveList(
  dives: Dive[],
  list: readonly Dive[],
): { dive: Dive | null; setLocation: Location | undefined } {
  if (list.length === 0) return { dive: null, setLocation: undefined };
  if (list.length === 1) return { dive: cloneDive(list[0]), setLocation: undefined };

  let merged = list[0];
  for (const dive of list.slice(1)) {
    const next = mergeTwoDives(dives, merged, dive, dive.when - merged.when, false);
    next.divetrip = getPreferredTrip(merged, dive);
    merged = next;
  }

  // Its site can get the location from that of another.
  let setLocation: Location | undefined;
  if (merged.diveSite && !hasGpsLocation(merged.diveSite)) {
    setLocation = list.find((d) => d.diveSite && hasGpsLocation(d.diveSite))?.diveSite?.location;
  }
  return { dive: merged, setLocation };
}

/** Merges only if the two look like the same dive, otherwise null. */
export const tryToMerge = (
  dives: Dive[],
  a: Dive,
  b: Dive,
  preferDownloaded: boolean,
): Dive | null => (likelySame(a, b) ? mergeTwoDives(dives, a, b, 0, preferDownloaded) : null);

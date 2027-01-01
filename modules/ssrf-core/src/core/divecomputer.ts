// AI-generated (Claude)
// Port of core/divecomputer.cpp: one dive computer's record of a dive. divemode_loop is in
// event.ts with the other loops.

import { createEvent } from './event';
import {
  DiveComputer,
  type DiveEvent,
  STRING_KEY_TIMEZONE_OFFSET,
  SURFACE_THRESHOLD,
} from './model';
import { compareStrings, idiv, lowerBound, lrint } from './numeric';
import { prefs } from './prefs';
import { MAX_SENSORS, NO_SENSOR, SampleTable } from './samples';
import { sha1Uint32 } from './sha1';

export const cloneEvent = (event: DiveEvent): DiveEvent =>
  Object.assign(Object.create(Object.getPrototypeOf(event) as object) as DiveEvent, event);

/** A copy that can be changed without the original changing. */
export function cloneDiveComputer(dc: DiveComputer, withSamples = true): DiveComputer {
  const copy = Object.assign(Object.create(DiveComputer.prototype) as DiveComputer, dc);
  copy.samples = withSamples ? dc.samples.slice() : new SampleTable();
  copy.events = withSamples ? dc.events.map(cloneEvent) : [];
  copy.extraData = dc.extraData.map((data) => ({ ...data }));
  copy.tankSensorMappings = dc.tankSensorMappings.map((mapping) => ({ ...mapping }));
  return copy;
}

// --- Made up profiles ----------------------------------------------------------------

/**
 * A profile of six points for a dive of which only the figures are known: down to the
 * maximum, along it, up to `dFrac` of it, along that, and up. "slope" in mm per second is the
 * same everywhere, and the area under it has to match the average depth. False if it cannot.
 */
function fillSamples(
  s: SampleTable,
  maxD: number,
  avgD: number,
  maxT: number,
  slope: number,
  dFrac: number,
): boolean {
  const tFrac = maxT * (1 - avgD / maxD);
  const t1 = lrint(maxD / slope);
  const t4 = lrint(maxT - t1 * dFrac);
  const t3 = lrint(t4 - (tFrac - t1) / (1 - dFrac));
  const t2 = lrint(t3 - t1 * (1 - dFrac));

  if (t1 < 0 || t1 > t2 || t2 > t3 || t3 > t4 || t4 > maxT) return false;

  const shallow = lrint(maxD * dFrac);
  setPoint(s, 1, t1, maxD);
  setPoint(s, 2, t2, maxD);
  setPoint(s, 3, t3, shallow);
  setPoint(s, 4, t4, shallow);
  return true;
}

function setPoint(s: SampleTable, index: number, time: number, depth: number): void {
  s.time.set(index, time);
  s.depth.set(index, depth);
}

/**
 * Without an average depth: a rectangle for short or shallow dives, otherwise one with a stop
 * of 3 minutes at 5 m.
 */
function fillSamplesNoAvg(s: SampleTable, maxD: number, maxT: number, slope: number): void {
  const descent = lrint(maxD / slope);
  setPoint(s, 1, descent, maxD);
  if (maxD < 10000 || maxT < 600) {
    setPoint(s, 2, maxT - descent, maxD);
  } else {
    setPoint(s, 2, maxT - descent - 180, maxD);
    setPoint(s, 3, maxT - lrint(5000 / slope) - 180, 5000);
    setPoint(s, 4, maxT - lrint(5000 / slope), 5000);
  }
}

/** Gives a dive without samples a profile that fits its duration and depths. */
export function fakeDc(dc: DiveComputer): void {
  const maxT = dc.duration;
  const maxD = dc.maxdepth;
  let avgD = dc.meandepth;
  const s = dc.samples;

  if (!maxT || !maxD) {
    s.clear();
    return;
  }

  if (s.length > 6) s.erase(6, s.length);
  while (s.length < 6) s.append();
  s.time.set(5, maxT);
  for (let i = 0; i < 6; i += 1) {
    s.bearing.set(i, -1);
    s.ndl.set(i, -1);
  }
  dc.lastManualTime = dc.duration;

  if (avgD === 0) {
    fillSamplesNoAvg(s, maxD, maxT, Math.max((2.0 * maxD) / maxT, prefs.ascratelast6m));
    if (s.time.get(3) === 0) {
      s.erase(4, 6);
      s.time.set(3, maxT);
    }
    return;
  }

  // An average as deep as the maximum is no reasonable one.
  if (avgD < idiv(maxD, 10) || avgD >= maxD) {
    avgD = idiv(maxD + 10000, 3);
    if (avgD > maxD) avgD = idiv(maxD * 2, 3);
  }
  if (!avgD) avgD = 1;

  // First a sane ascent. Then a deep dive followed by a much shallower part. Then anything.
  if (fillSamples(s, maxD, avgD, maxT, prefs.ascratelast6m, 0.33)) return;
  if (fillSamples(s, maxD, avgD, maxT, 10000.0 / 60, 0.1)) return;
  fillSamples(s, maxD, avgD, maxT, 10000.0, 0.01);
}

// --- Samples ------------------------------------------------------------------------

/** mm, of the last sample up to `time`. */
export function getDepthAtTime(dc: DiveComputer, time: number): number {
  const { samples } = dc;
  let depth = 0;
  for (let i = 0; i < samples.length; i += 1) {
    if (samples.time.get(i) > time) break;
    depth = samples.depth.get(i);
  }
  return depth;
}

/** Adds a sample, which knows the sensors of the one before. Returns its index. */
export function prepareSample(dc: DiveComputer): number {
  const { samples } = dc;
  const index = samples.append();
  if (index > 0) {
    for (const sensor of samples.sensor) {
      if (sensor.used) sensor.set(index, sensor.get(index - 1));
    }
  }
  return index;
}

/** The slots that have a pressure in some sample. */
export function usedPressureSlots(samples: SampleTable): number[] {
  const slots: number[] = [];
  for (let slot = 0; slot < MAX_SENSORS; slot += 1) {
    if (samples.pressure[slot].used) slots.push(slot);
  }
  return slots;
}

/** The sensors that reported a pressure, sorted. */
export function getTankSensorIds(dc: DiveComputer): number[] {
  const { samples } = dc;
  const ids = new Set<number>();
  for (const slot of usedPressureSlots(samples)) {
    const pressure = samples.pressure[slot];
    const sensor = samples.sensor[slot];
    for (let i = 0; i < samples.length; i += 1) {
      if (pressure.get(i)) ids.add(sensor.get(i));
    }
  }
  return [...ids].sort((a, b) => a - b);
}

/** A sensor without a pressure, or with an id that cannot be, is none. */
export function fixupDcSampleSensors(dc: DiveComputer): void {
  const { samples } = dc;
  for (let slot = 0; slot < MAX_SENSORS; slot += 1) {
    const pressure = samples.pressure[slot];
    const sensor = samples.sensor[slot];
    if (!pressure.used) {
      // Most slots of most dives.
      sensor.reset(NO_SENSOR);
      continue;
    }
    for (let i = 0; i < samples.length; i += 1) {
      if (sensor.get(i) < 0) {
        sensor.set(i, NO_SENSOR);
        pressure.set(i, 0);
      } else if (!pressure.get(i)) {
        sensor.set(i, NO_SENSOR);
      }
    }
  }
}

/** The time under water and the average depth of it, without the time at the surface. */
export function fixupDcDuration(dc: DiveComputer): void {
  const { length, time: times, depth: depths } = dc.samples;
  let duration = 0;
  let lasttime = 0;
  let lastdepth = 0;
  let depthtime = 0;
  for (let i = 0; i < length; i += 1) {
    const time = times.get(i);
    const depth = depths.get(i);
    if (depth < 0) continue;
    if (depth > SURFACE_THRESHOLD || lastdepth > SURFACE_THRESHOLD) {
      duration += time - lasttime;
      depthtime += idiv((time - lasttime) * (depth + lastdepth), 2);
    }
    lastdepth = depth;
    lasttime = time;
  }
  if (duration) {
    dc.duration = duration;
    dc.meandepth = idiv(depthtime + idiv(duration, 2), duration);
  }
}

/** When the diver was last in the water, which is later than the duration if he surfaced. */
export function dcTotaltime(dc: DiveComputer): number {
  const { samples } = dc;
  let time = dc.duration;
  for (let i = samples.length - 1; i >= 0; i -= 1) {
    time = samples.time.get(i);
    if (samples.depth.get(i) >= SURFACE_THRESHOLD) break;
  }
  return time;
}

// --- Events -------------------------------------------------------------------------

/** Adds in its place, which it returns. */
export function addEventToDc(dc: DiveComputer, event: DiveEvent): number {
  const index = lowerBound(
    dc.events,
    (other) => other.time - event.time || compareStrings(other.name, event.name),
  );
  dc.events.splice(index, 0, event);
  return index;
}

export function addEvent(
  dc: DiveComputer,
  time: number,
  type: number,
  flags: number,
  value: number,
  name: string,
): DiveEvent {
  const event = createEvent(time, type, flags, value, name);
  addEventToDc(dc, event);
  return event;
}

// --- What it is ---------------------------------------------------------------------

/** The id of a device from its serial number. 0 for none. */
export const calculateStringHash = (text: string): number => (text === '' ? 0 : sha1Uint32(text));

export function addExtraData(dc: DiveComputer, key: string, value: string): void {
  if (key === 'Serial') {
    dc.deviceid = calculateStringHash(value);
    dc.serial = value;
  }
  // The last two are of old Garmin and Uwatec imports.
  if (key === 'FW Version' || key === 'Firmware' || key === 'DC Firmware Version') {
    dc.fwVersion = value;
  }
  if (key === STRING_KEY_TIMEZONE_OFFSET && /^\s*[+-]?\d+$/.test(value)) {
    dc.timezoneOffset = Number.parseInt(value, 10);
  }
  dc.extraData.push({ key, value });
}

/** As strcasecmp() == 0. */
export const sameIgnoringCase = (a: string, b: string): boolean =>
  a === b || a.toLowerCase() === b.toLowerCase();

/** Whether both are of the same dive: 1 if they are, -1 if certainly not, 0 if unknown. */
export function matchOneDc(a: DiveComputer, b: DiveComputer): number {
  if (a.model === '' || b.model === '' || !sameIgnoringCase(a.model, b.model)) return 0;
  if (a.deviceid !== b.deviceid) return 0;
  if (!a.diveid || !b.diveid) return 0;
  return a.diveid === b.diveid && a.when === b.when ? 1 : -1;
}

const PLANNER_DC_NAME = 'planned dive';
export const MANUAL_DC_NAME = 'manually added dive';

export const isDcPlanner = (dc: DiveComputer): boolean => dc.model === PLANNER_DC_NAME;

export function makePlannerDc(dc: DiveComputer): void {
  dc.model = PLANNER_DC_NAME;
}

export const isDcManuallyAddedDive = (dc: DiveComputer): boolean => dc.model === MANUAL_DC_NAME;

export function makeManuallyAddedDiveDc(dc: DiveComputer): void {
  dc.model = MANUAL_DC_NAME;
}

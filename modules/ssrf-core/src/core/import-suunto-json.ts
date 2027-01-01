// AI-generated (Claude)
// Port of core/import-suunto-json.cpp: the JSON the Suunto app exports of a dive. Knows the
// Nautic ("Vaasa"), Nautic S, Ocean ("Porvoo"), EON Core, EON Steel and D5.
//
// The FIT file the app writes beside it, which has the gas mix and the gradient factors of an
// Ocean, is not read, as patch 0007 has it: that takes a desktop's two files at once.
//
// A value of another type than expected counts as not there, see the readers below.

import { addEvent, addExtraData, prepareSample } from './divecomputer';
import { addGasSwitchEvent, getOrCreateCylinder } from './dive';
import { recordDive } from './divelist';
import { createSite } from './divesitetable';
import { reportError, reportInfo } from './errors';
import { DiveMode } from './gas';
import {
  Dive,
  STRING_KEY_TIMEZONE_OFFSET,
  TIMEZONE_OFFSET_INVALID,
  type Cylinder,
  type DiveLog,
} from './model';
import { idiv, lrint, toInt } from './numeric';
import type { Steps } from './steps';
import { isSpace } from './strtod';
import { emptyTm, utcMktime } from './time';
import { createLocation } from './units';

/** The app exports every activity, running too. */
const ACTIVITY_SCUBA = 51;

/** How many samples go into one step. */
const SAMPLES_PER_STEP = 500;

/**
 * No dive has more. A damaged gas number would otherwise make as many cylinders as it says,
 * which is where C++ runs out of memory.
 */
const MAX_CYLINDERS = 256;

// --- Reading JSON, as QJsonValue does ---------------------------------------------------

type Json = Readonly<Record<string, unknown>>;
const NOTHING: Json = {};

const toObject = (value: unknown): Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Json) : NOTHING;
const toArray = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : []);
const toText = (value: unknown): string => (typeof value === 'string' ? value : '');
const toNumber = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : 0;
const toInteger = (value: unknown, fallback = 0): number =>
  typeof value === 'number' ? toInt(Math.max(-2147483648, Math.min(value, 2147483647))) : fallback;
const isEmpty = (object: Json): boolean => Object.keys(object).length === 0;

// Of what is there and null, `contains()` is true.
const has = (object: Json, key: string): boolean => object[key] !== undefined;

/** Suunto has Pa, Subsurface mbar. */
const paToMbar = (pa: number): number => lrint(pa / 100.0);
/** From m3 per second to ml per minute. */
const ventilationToSac = (ventilation: number): number => lrint(ventilation * 60000000.0);

// --- Timestamps -------------------------------------------------------------------------

type Timestamp = {
  /** ms since 1970 of the time on the watch, taken as UTC as everywhere in the core */
  localMs: number;
  /** s east of UTC */
  offset: number;
};

/** "2026-08-20T15:27:23.140+02:00". Undefined if it is anything less. */
function parseIso8601(text: string): Timestamp | undefined {
  let at = 0;
  let complete = true;
  const number = (): number => {
    while (isSpace(text.charCodeAt(at))) at += 1;
    const negative = text[at] === '-';
    if (negative || text[at] === '+') at += 1;
    const from = at;
    let value = 0;
    for (;;) {
      const digit = text.charCodeAt(at) - 48;
      if (!(digit >= 0 && digit <= 9)) break;
      value = value * 10 + digit;
      at += 1;
    }
    if (at === from) complete = false;
    return negative ? -value : value;
  };
  const skip = (separator: string): void => {
    if (text[at] === separator) at += 1;
    else complete = false;
  };

  const tm = emptyTm();
  tm.year = number();
  skip('-');
  tm.mon = number() - 1;
  skip('-');
  tm.mday = number();
  skip('T');
  tm.hour = number();
  skip(':');
  tm.min = number();
  skip(':');
  tm.sec = number();
  skip('.');
  const ms = number();
  // What is not a plus is a minus.
  const east = text[at] === '+';
  at += 1;
  const hours = number();
  if (!complete) {
    reportInfo(`Suunto JSON: failed to parse timestamp '${text}'`);
    return undefined;
  }
  skip(':');
  const minutes = complete ? number() : 0;
  const offset = hours * 3600 + minutes * 60;
  return { localMs: utcMktime(tm) * 1000 + ms, offset: east ? offset : -offset };
}

/** When a sample was taken, in ms since 1970 UTC. 0 if it does not say. */
function sampleTime(sample: Json): number {
  const text = toText(sample.TimeISO8601);
  const timestamp = text === '' ? undefined : parseIso8601(text);
  return timestamp ? timestamp.localMs - timestamp.offset * 1000 : 0;
}

// --- Temperatures ------------------------------------------------------------------------

/** A reading further away than this says nothing of a sample. */
const MAX_TEMPERATURE_DISTANCE_MS = 15000;

/** The temperatures come in samples of their own. This finds the one closest to a time. */
class TemperatureReadings {
  private readonly readings: { time: number; kelvin: number; index: number }[] = [];
  private sorted = true;

  add(time: number, kelvin: number): void {
    const { readings } = this;
    if (readings.length > 0 && readings[readings.length - 1].time > time) this.sorted = false;
    readings.push({ time, kelvin, index: readings.length });
  }

  /** In Kelvin, 0 for none. Of two at the same distance, the one that came first. */
  closest(time: number): number {
    const { readings } = this;
    if (!this.sorted) {
      readings.sort((a, b) => a.time - b.time || a.index - b.index);
      this.sorted = true;
    }
    const after = this.firstFrom(time);
    const next = readings[after];
    // Of those at the same time, the first.
    const before = after > 0 ? readings[this.firstFrom(readings[after - 1].time)] : undefined;
    let best = next;
    if (before && (!next || this.isCloser(before, next, time))) best = before;
    return best && Math.abs(best.time - time) < MAX_TEMPERATURE_DISTANCE_MS ? best.kelvin : 0;
  }

  private isCloser(
    before: { time: number; index: number },
    next: { time: number; index: number },
    time: number,
  ): boolean {
    const difference = time - before.time - (next.time - time);
    return difference < 0 || (difference === 0 && before.index < next.index);
  }

  private firstFrom(time: number): number {
    let from = 0;
    let to = this.readings.length;
    while (from < to) {
      const middle = (from + to) >>> 1;
      if (this.readings[middle].time < time) from = middle + 1;
      else to = middle;
    }
    return from;
  }
}

// --- The header --------------------------------------------------------------------------

/** From the name inside Suunto to that of the product. */
function mapDeviceName(name: string): string {
  if (name === 'Vaasa') return 'Suunto Nautic';
  if (name === 'Porvoo') return 'Suunto Ocean';
  // EON Core and EON Steel go by their names.
  return `Suunto ${name}`;
}

/** The first that is above 0. Nautic and EON name some values differently. */
const firstPositive = (...values: unknown[]): number =>
  values.map(toNumber).find((value) => value > 0) ?? 0;

function parseHeader(header: Json, d: Dive): void {
  const dc = d.dcs[0];
  const datetime = toText(header.DateTime);
  const start = datetime === '' ? undefined : parseIso8601(datetime);
  if (start) {
    if (start.localMs !== 0) d.when = dc.when = idiv(start.localMs, 1000);
    if (start.offset !== TIMEZONE_OFFSET_INVALID) {
      addExtraData(dc, STRING_KEY_TIMEZONE_OFFSET, String(start.offset));
    }
  }

  const device = toObject(header.Device);
  const info = toObject(device.Info);
  const name = toText(device.Name);
  if (name !== '') dc.model = mapDeviceName(name);
  for (const [key, value] of [
    ['Serial', device.SerialNumber],
    ['FW Version', info.SW],
    ['HW version', info.HW],
  ] as const) {
    if (toText(value) !== '') addExtraData(dc, key, toText(value));
  }

  const depth = toObject(header.Depth);
  const maxDepth = toNumber(depth.Max);
  if (maxDepth > 0) dc.maxdepth = lrint(maxDepth * 1000.0);
  const meanDepth = firstPositive(header.DepthAverage, depth.Avg);
  if (meanDepth > 0) dc.meandepth = lrint(meanDepth * 1000.0);
  const duration = firstPositive(header.DiveTime, header.Duration);
  if (duration > 0) dc.duration = lrint(duration);

  // Kelvin. "Min" is the warmer of the two on some.
  const temperature = toObject(header.Temperature);
  const a = toNumber(temperature.Max);
  const b = toNumber(temperature.Min);
  if (a > 0 && b > 0) {
    d.watertemp = d.mintemp = lrint(Math.min(a, b) * 1000.0);
    d.maxtemp = lrint(Math.max(a, b) * 1000.0);
  }

  const notes = toText(header.Notes);
  if (notes !== '' && notes !== 'null') d.notes = notes;
  dc.divemode = DiveMode.OC;
}

// --- The samples -------------------------------------------------------------------------

/** What the passes over the samples share. */
type Import = {
  log: DiveLog;
  dive: Dive;
  header: Json;
  samples: readonly Json[];
  /** Of each sample, see sampleTime(). */
  times: Float64Array;
  /** What the gas numbers start at. */
  gasOffset: number;
  /** ms since 1970 UTC, 0 if there is no telling. */
  diveStart: number;
  /** The gases that a pressure or a ventilation was reported for. */
  reported: Set<number>;
};

/** Null for the number of no gas. */
const cylinderOf = (dive: Dive, gas: number): Cylinder | null =>
  gas < 0 || gas >= MAX_CYLINDERS ? null : getOrCreateCylinder(dive, gas);

/** Nautic has "DiveEvents", one of each kind to a sample; EON has "Events", a list. */
const eonEvents = (sample: Json): Json[] => toArray(sample.Events).map(toObject);

const isActive = (event: Json, type: string): boolean =>
  event.Active === true && event.Type === type;

/** The first pass: when the dive starts, where, and what other samples refer to. */
function* parseSurroundings(state: Import): Steps<TemperatureReadings> {
  const { dive, samples, times, header, log } = state;
  const dc = dive.dcs[0];
  const temperatures = new TemperatureReadings();
  let surfacePressure = toNumber(toObject(header.Diving).SurfacePressure);
  if (surfacePressure > 0) dc.surfacePressure = paToMbar(surfacePressure);
  else surfacePressure = 0;

  for (let i = 0; i < samples.length; i += 1) {
    if (i % SAMPLES_PER_STEP === 0) yield;
    const sample = samples[i];
    times[i] = sampleTime(sample);

    // Of the water. DeviceInternalTemperature is another.
    const kelvin = toNumber(sample.Temperature);
    if (kelvin > 0) temperatures.add(times[i], kelvin);

    if (state.diveStart === 0) {
      const started =
        toObject(sample.DiveEvents).DiveStatus === true ||
        eonEvents(sample).some((event) => isActive(toObject(event.State), 'Dive Active'));
      if (started) state.diveStart = times[i];
    }

    const origin = toObject(sample.DiveRouteOrigin);
    const latitude = toNumber(origin.Latitude);
    const longitude = toNumber(origin.Longitude);
    if (latitude !== 0 && longitude !== 0) {
      const location = createLocation(latitude, longitude);
      dive.diveSite = createSite(log.sites, `${dc.model} dive`, location);
    }

    if (has(sample, 'SurfacePressure') && surfacePressure === 0) {
      surfacePressure = toNumber(sample.SurfacePressure);
      if (surfacePressure > 0) dc.surfacePressure = paToMbar(surfacePressure);
    }
  }
  return temperatures;
}

/** The second pass: the profile, and the events but for the gas switches. */
function* parseProfile(state: Import, temperatures: TemperatureReadings): Steps<void> {
  const { dive, samples, times, diveStart } = state;
  const dc = dive.dcs[0];
  // The core has one sample per second. Where Suunto has more they are close to identical.
  let last = -1;
  for (let i = 0; i < samples.length; i += 1) {
    if (i % SAMPLES_PER_STEP === 0) yield;
    if (times[i] === 0) continue;
    const sample = samples[i];
    const elapsed = idiv(times[i] - diveStart, 1000);
    if (has(sample, 'Depth') && elapsed >= 0 && elapsed !== last) {
      last = elapsed;
      addSample(state, sample, elapsed, temperatures.closest(times[i]));
    }
    for (const name of eventNames(sample)) addEvent(dc, Math.max(elapsed, 0), 0, 0, 0, name);
  }
}

function addSample(state: Import, sample: Json, elapsed: number, kelvin: number): void {
  const { dive, gasOffset, reported } = state;
  const columns = dive.dcs[0].samples;
  const at = prepareSample(dive.dcs[0]);
  columns.time.set(at, elapsed);
  columns.depth.set(at, lrint(toNumber(sample.Depth) * 1000.0));
  if (kelvin > 0) columns.temperature.set(at, lrint(kelvin * 1000.0));

  const ceiling = toNumber(sample.Ceiling);
  if (ceiling > 0) {
    columns.stopdepth.set(at, lrint(ceiling * 1000.0));
    columns.inDeco.set(at, 1);
  }
  if (has(sample, 'NoDecTime')) columns.ndl.set(at, toInteger(sample.NoDecTime));
  if (has(sample, 'TimeToSurface')) columns.tts.set(at, toInteger(sample.TimeToSurface));

  let sac = 0;
  for (const value of toArray(sample.Cylinders)) {
    const cylinder = toObject(value);
    const gas = toInteger(cylinder.GasNumber) - gasOffset;

    // Several tanks of the same gas are "Pressure", "Pressure2", "Pressure3", one of them
    // null where its transmitter was not heard.
    let sensor = gas;
    for (let tank = 1; ; tank += 1) {
      const pressure = cylinder[tank === 1 ? 'Pressure' : `Pressure${tank}`];
      if (pressure === undefined) break;
      const pa = toNumber(pressure);
      if (pa > 0 && sensor < MAX_CYLINDERS) {
        cylinderOf(dive, sensor);
        reported.add(sensor);
        columns.addPressure(at, sensor, paToMbar(pa));
      }
      sensor += 1;
    }

    // At surface pressure. Nautic has it by gas, EON for all of them.
    const ventilation = toNumber(cylinder.Ventilation);
    if (ventilation > 0) {
      cylinderOf(dive, gas);
      reported.add(gas);
      sac += ventilationToSac(ventilation);
    }
  }
  const ventilation = toNumber(sample.Ventilation);
  if (ventilation > 0) sac += ventilationToSac(ventilation);
  if (sac) columns.sac.set(at, sac);
}

function eventNames(sample: Json): string[] {
  const names: string[] = [];
  if (has(sample, 'DiveEvents')) {
    const events = toObject(sample.DiveEvents);
    if (toObject(events.State).Type === 'At Safety Stop') names.push('safety stop');
    if (isActive(toObject(events.Warning), 'NoDecoTime')) names.push('low NDL');
    if (isActive(toObject(events.Notify), 'Depth')) names.push('depth alarm');
  }
  for (const event of eonEvents(sample)) {
    const notify = toObject(event.Notify);
    if (isActive(notify, 'Safety Stop')) names.push('safety stop');
    if (isActive(notify, 'Depth')) names.push('depth alarm');
    if (isActive(toObject(event.Alarm), 'Ascent Speed')) names.push('ascent');
    if (isActive(toObject(event.Warning), 'Mandatory Safety Stop')) names.push('safety stop');
  }
  return names;
}

// --- Gases -------------------------------------------------------------------------------

/** The gases a sample switches to. Below 0 for one without a number. */
function gasSwitches(sample: Json, gasOffset: number): number[] {
  const gases: number[] = [];
  const read = (event: Json) => {
    if (!has(event, 'GasSwitch')) return;
    gases.push(toInteger(toObject(event.GasSwitch).GasNumber, -1) - gasOffset);
  };
  read(toObject(sample.DiveEvents));
  eonEvents(sample).forEach(read);
  return gases;
}

/** Mix, size and pressures. A gas is the cylinder of the same number. */
function parseGases(state: Import): void {
  const { dive, header, samples, gasOffset, reported } = state;
  const used = new Set(reported);
  for (const sample of samples) {
    for (const gas of gasSwitches(sample, gasOffset)) used.add(gas);
  }

  toArray(toObject(header.Diving).Gases).forEach((value, i) => {
    const gas = toObject(value);
    // EON and D5 do not give the number, which then is the place in the list.
    const numbered = has(gas, 'GasNumber');
    const index = numbered ? toInteger(gas.GasNumber, i + gasOffset) - gasOffset : i;
    // The list has the gases that are set on the computer and not used in this dive too.
    const cylinder = used.has(index) ? cylinderOf(dive, index) : null;
    if (!cylinder) return;

    const o2 = toNumber(gas.Oxygen);
    const he = toNumber(gas.Helium);
    cylinder.gasmix = {
      o2: o2 > 0 ? lrint(o2 * 1000) : cylinder.gasmix.o2,
      he: he > 0 ? lrint(he * 1000) : cylinder.gasmix.he,
    };
    const size = toNumber(gas.TankSize);
    if (size > 0) cylinder.size = lrint(size * 1000000.0);
    const fillPressure = toNumber(gas.TankFillPressure);
    if (fillPressure > 0) cylinder.workingpressure = paToMbar(fillPressure);
    const start = toNumber(gas.StartPressure);
    if (start > 0) {
      cylinder.start = paToMbar(start);
      cylinder.startPressureIsExplicit = numbered;
    }
    const end = toNumber(gas.EndPressure);
    if (end > 0) cylinder.end = paToMbar(end);
  });
}

/** The last pass: the event of a switch has the mix of its cylinder, which has to be there. */
function parseGasSwitches(state: Import): void {
  const { dive, samples, times, diveStart, gasOffset } = state;
  if (diveStart === 0) return;
  // Within one second they are the same switch, reported again.
  let last = -1;
  for (let i = 0; i < samples.length; i += 1) {
    if (times[i] === 0) continue;
    // A switch before the dive is one at its start.
    const elapsed = times[i] < diveStart ? 0 : idiv(times[i] - diveStart, 1000);
    if (elapsed === last) continue;
    for (const gas of gasSwitches(samples[i], gasOffset)) {
      if (cylinderOf(dive, gas)) addGasSwitchEvent(dive, dive.dcs[0], elapsed, gas);
      last = elapsed;
    }
  }
}

// --- The file ------------------------------------------------------------------------------

/** Adds the dive in `text` to `log`. Returns how many it added: 0 if it is not of a dive. */
export function* suuntoJsonImport(text: string, log: DiveLog): Steps<number> {
  let root: unknown;
  try {
    root = JSON.parse(text);
  } catch {
    return 0;
  }
  yield;

  const deviceLog = toObject(toObject(root).DeviceLog);
  if (isEmpty(deviceLog)) return 0;
  const header = toObject(deviceLog.Header);
  if (isEmpty(header)) {
    reportError('Suunto JSON: DeviceLog present but Header is missing');
    return 0;
  }
  const activity = toInteger(header.ActivityType);
  if (activity !== ACTIVITY_SCUBA) {
    reportInfo(`Suunto JSON: skipping non-dive activity type ${activity}`);
    return 0;
  }

  const dive = new Dive();
  const samples = toArray(deviceLog.Samples).map(toObject);
  const device = toText(toObject(header.Device).Name);
  const state: Import = {
    log,
    dive,
    header,
    samples,
    times: new Float64Array(samples.length),
    gasOffset: device === 'Vaasa' || device === 'Porvoo' ? 0 : 1,
    diveStart: 0,
    reported: new Set(),
  };
  parseHeader(header, dive);
  const temperatures = yield* parseSurroundings(state);
  if (state.diveStart === 0) reportInfo('Suunto JSON: could not determine dive start time');
  else yield* parseProfile(state, temperatures);
  parseGases(state);
  // Without a transmitter and without a switch there still was a cylinder.
  if (dive.cylinders.length === 0) getOrCreateCylinder(dive, 0);
  parseGasSwitches(state);

  recordDive(log.dives, dive);
  return 1;
}

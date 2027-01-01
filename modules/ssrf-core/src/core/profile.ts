// AI-generated (Claude)
// Port of core/profile.{h,cpp}: everything the profile of a dive is drawn from.
//
// C++ has an array of structs of about 450 bytes. Here each field is a typed array (see
// PlotInfo), so a dive of 3,000 points takes some thirty allocations instead of thousands.

import {
  addSegment,
  decoAllowedDepth,
  DecoState,
  DecoStateCache,
  getGf,
  nuclearRegeneration,
  surfaceGradientFactor,
  TISSUES,
  tissueToleranceCalc,
  vpmbNextGradient,
  vpmbStartGradient,
} from './deco';
import {
  depthToAtm,
  depthToBar,
  depthToMbar,
  depthToMbarf,
  gasMod,
  getDiveStatusAt,
  getMaximalGas,
  getSurfacePressure,
  hasGaschangeEvent,
  mbarToDepth,
} from './dive';
import { addEvent } from './divecomputer';
import { initDecompression } from './divelist';
import { gasVolume } from './equipment';
import { DivemodeLoop, GasmixLoop } from './event';
import {
  DiveMode,
  fillPressures,
  GASMIX_INVALID,
  gasmixIsInvalid,
  getO2,
  sameGasmix,
  type GasMix,
} from './gas';
import { populatePressureInformation } from './gaspressures';
import { SampleEvent, state, SURFACE_THRESHOLD, type Dive, type DiveComputer } from './model';
import { idiv, interpolate, lrint, toInt } from './numeric';
import { ascentVelocity } from './planner';
import { CcrPo2Loop } from './po2';
import { DecoMode, prefDecoMode, prefs } from './prefs';
import { MAX_O2_SENSORS, MAX_SENSORS } from './samples';
import { HE_DENSITY, mOrFt, N2_DENSITY, N2_IN_AIR, O2_DENSITY, O2_IN_AIR } from './units';

/** s. From here on an NDL or a TTS is "more than two hours". */
const MAX_PROFILE_DECO = 7200;
/** Of a tissue's pressure: below it there is no gradient, at 100 it is the M value. */
const AMB_PERCENTAGE = 50.0;
/** INT_MAX, as a time in a dive: its end. */
const END_OF_TIME = 2147483647;

export enum Velocity {
  STABLE,
  SLOW,
  MODERATE,
  FAST,
  CRAZY,
}

export enum PlotDiveType {
  AIR,
  NITROX,
  TRIMIX,
  FREEDIVING,
}

/**
 * `struct plot_info` and its `plot_data`. Point `i` of the plot is element `i` of every
 * array; an array may be longer than `nr`. The first two points and the last two are there
 * for the lines to start and end on, and hold nothing that was recorded.
 */
export class PlotInfo {
  /** How many points there are. */
  nr = 0;
  readonly nrCylinders: number;
  maxtime = 0;
  meandepth = 0;
  maxdepth = 0;
  minpressure = 0;
  maxpressure = 0;
  minhr = 0;
  maxhr = 0;
  mintemp = 0;
  maxtemp = 0;
  diveType: PlotDiveType = PlotDiveType.AIR;
  endtempcoord = 0;
  maxpp = 0;
  waypointAboveCeiling = false;

  // What the samples say, in the units of SampleTable.
  readonly sec: Int32Array;
  readonly depth: Int32Array;
  readonly temperature: Int32Array;
  /** 0 or 1 */
  readonly inDeco: Int32Array;
  readonly ndl: Int32Array;
  readonly tts: Int32Array;
  readonly rbt: Int32Array;
  readonly stoptime: Int32Array;
  readonly stopdepth: Int32Array;
  readonly cns: Int32Array;
  readonly heartbeat: Int32Array;
  readonly bearing: Int32Array;
  /** ml per minute. Calculated where the computer has none. */
  readonly sac: Int32Array;
  /** mm times s, since the start */
  readonly runningSum: Float64Array;
  /** mbar. Of a rebreather, what its sensors agree on, or the setpoint. 0 for OC. */
  readonly o2pressure: Int32Array;
  readonly o2setpoint: Int32Array;
  /** mbar, MAX_O2_SENSORS for each point */
  readonly o2sensor: Int32Array;

  // mbar, `nrCylinders` for each point: cylinder + point * nrCylinders.
  readonly sensorPressure: Int32Array;
  readonly interpolatedPressure: Int32Array;

  // What is calculated from it. Depths in mm, times in s, pressures in bar unless noted.
  readonly smoothed: Int32Array;
  /** mm per s, down is positive */
  readonly speed: Int32Array;
  /** Velocity */
  readonly velocity: Int32Array;
  readonly pressureTime: Int32Array;
  readonly po2: Float64Array;
  readonly pn2: Float64Array;
  readonly phe: Float64Array;
  /** mbar */
  readonly scrOcPo2: Int32Array;
  readonly mod: Int32Array;
  readonly ead: Int32Array;
  readonly end: Int32Array;
  readonly eadd: Int32Array;
  /** g per l */
  readonly density: Float64Array;

  // Deco, by the preferences and the dives before.
  readonly ambpressure: Float64Array;
  readonly ceiling: Int32Array;
  readonly gfline: Float64Array;
  /** percent */
  readonly surfaceGf: Float64Array;
  /** 1 is the M value */
  readonly currentGf: Float64Array;
  /** 0 or 1 */
  readonly icdWarning: Int32Array;
  /** 0 or 1 */
  readonly inDecoCalc: Int32Array;
  readonly ndlCalc: Int32Array;
  readonly ttsCalc: Int32Array;
  readonly stoptimeCalc: Int32Array;
  readonly stopdepthCalc: Int32Array;
  /** The NDL of the computer, which `calcndltts` replaces in `ndl` near the surface. */
  recordedNdl: Int32Array;

  /** TISSUES for each point, only if asked for (see PlotOptions). */
  ceilings: Int32Array | undefined;
  percentages: Int32Array | undefined;

  constructor(nrCylinders: number, capacity: number) {
    const ints = (): Int32Array => new Int32Array(capacity);
    const doubles = (): Float64Array => new Float64Array(capacity);
    this.nrCylinders = nrCylinders;
    this.sec = ints();
    this.depth = ints();
    this.temperature = ints();
    this.inDeco = ints();
    this.ndl = ints();
    this.tts = ints();
    this.rbt = ints();
    this.stoptime = ints();
    this.stopdepth = ints();
    this.cns = ints();
    this.heartbeat = ints();
    this.bearing = ints();
    this.sac = ints();
    this.runningSum = doubles();
    this.o2pressure = ints();
    this.o2setpoint = ints();
    this.o2sensor = new Int32Array(capacity * MAX_O2_SENSORS);
    this.sensorPressure = new Int32Array(capacity * nrCylinders);
    this.interpolatedPressure = new Int32Array(capacity * nrCylinders);
    this.smoothed = ints();
    this.speed = ints();
    this.velocity = ints();
    this.pressureTime = ints();
    this.po2 = doubles();
    this.pn2 = doubles();
    this.phe = doubles();
    this.scrOcPo2 = ints();
    this.mod = ints();
    this.ead = ints();
    this.end = ints();
    this.eadd = ints();
    this.density = doubles();
    this.ambpressure = doubles();
    this.ceiling = ints();
    this.gfline = doubles();
    this.surfaceGf = doubles();
    this.currentGf = doubles();
    this.icdWarning = ints();
    this.inDecoCalc = ints();
    this.ndlCalc = ints();
    this.ttsCalc = ints();
    this.stoptimeCalc = ints();
    this.stopdepthCalc = ints();
    this.recordedNdl = this.ndl;
  }
}

/** mbar: what was measured, or else what was interpolated. */
export function getPlotPressure(pi: PlotInfo, idx: number, cylinder: number): number {
  const at = cylinder + idx * pi.nrCylinders;
  return pi.sensorPressure[at] || pi.interpolatedPressure[at];
}

// --- From the samples to the points ------------------------------------------------

type Limits = Pick<
  PlotInfo,
  'maxdepth' | 'maxtime' | 'minpressure' | 'maxpressure' | 'minhr' | 'maxhr' | 'mintemp' | 'maxtemp'
>;

/** The axes: over all dive computers, so that they stay when the user changes between them. */
function calculateMaxLimits(dive: Dive, givenDc: DiveComputer, inPlanner: boolean): Limits {
  let foundSampleBeyondLastEvent = false;
  let maxdepth = dive.maxdepth;
  let maxtime = 0;
  let maxpressure = 0;
  let minpressure = Infinity;
  let maxhr = 0;
  let minhr = Infinity;
  let maxtemp = dive.maxtemp;

  for (const cyl of dive.cylinders) {
    if (cyl.start > maxpressure) maxpressure = cyl.start;
    if (cyl.end && cyl.end < minpressure) minpressure = cyl.end;
  }

  const dcs = dive.dcs.includes(givenDc) ? dive.dcs : [...dive.dcs, givenDc];
  for (const dc of dcs) {
    const { samples } = dc;
    const count = samples.length;
    if (dc.events.length > 0) maxtime = Math.max(maxtime, dc.events[dc.events.length - 1].time);

    for (const column of samples.pressure) {
      if (!column.used) continue;
      for (let i = 0; i < count; i += 1) {
        const pressure = column.get(i);
        if (pressure && pressure < minpressure) minpressure = pressure;
        if (pressure > maxpressure) maxpressure = pressure;
      }
    }

    let lastdepth = 0;
    for (let i = 0; i < count; i += 1) {
      const depth = samples.depth.get(i);
      const temperature = samples.temperature.get(i);
      const heartbeat = samples.heartbeat.get(i);
      const time = samples.time.get(i);
      if (temperature > maxtemp) maxtemp = temperature;
      if (heartbeat > maxhr) maxhr = heartbeat;
      if (heartbeat && heartbeat < minhr) minhr = heartbeat;
      if (depth > maxdepth) maxdepth = depth;
      // The first sample beyond the last event has to be in: a maxtime in the middle of the
      // last segment confuses populatePlotEntries().
      if (
        time > maxtime &&
        (depth > SURFACE_THRESHOLD ||
          lastdepth > SURFACE_THRESHOLD ||
          inPlanner ||
          !foundSampleBeyondLastEvent)
      ) {
        foundSampleBeyondLastEvent = true;
        maxtime = time;
      }
      lastdepth = depth;
    }
  }

  return {
    maxdepth,
    maxtime,
    maxpressure,
    minpressure: minpressure > maxpressure ? 0 : minpressure,
    minhr: minhr > maxhr ? maxhr : minhr,
    maxhr,
    mintemp: dive.mintemp,
    maxtemp,
  };
}

/** A point at every sample, at every event, and at least every ten seconds. */
function populatePlotEntries(dive: Dive, dc: DiveComputer, limits: Limits): PlotInfo {
  const { samples, events } = dc;
  const { maxtime } = limits;
  const pi = new PlotInfo(
    dive.cylinders.length,
    samples.length + 6 + idiv(maxtime, 10) + events.length,
  );
  Object.assign(pi, limits);

  const { sec, depth, runningSum, ndl, bearing, sac, nrCylinders } = pi;
  const isRebreather =
    dc.divemode === DiveMode.CCR || (dc.divemode === DiveMode.PSCR && dc.noO2sensors !== 0);
  /** What an inserted point has from the one before. */
  const carried = [
    pi.temperature,
    pi.inDeco,
    pi.tts,
    pi.rbt,
    pi.stoptime,
    pi.stopdepth,
    pi.cns,
    pi.heartbeat,
    ...(isRebreather ? [pi.o2pressure, pi.o2setpoint] : [pi.po2]),
  ];
  const addRunningSum = (i: number): void => {
    runningSum[i] = runningSum[i - 1] + idiv((depth[i] + depth[i - 1]) * (sec[i] - sec[i - 1]), 2);
  };

  // Two points before the start.
  let nr = 2;
  const insertEntry = (time: number, atDepth: number, atSac: number): void => {
    const i = nr;
    nr += 1;
    for (const column of carried) column[i] = column[i - 1];
    if (isRebreather) {
      const from = (i - 1) * MAX_O2_SENSORS;
      pi.o2sensor.copyWithin(from + MAX_O2_SENSORS, from, from + MAX_O2_SENSORS);
    }
    sec[i] = time;
    depth[i] = atDepth;
    addRunningSum(i);
    sac[i] = atSac;
    ndl[i] = -1;
    bearing[i] = -1;
  };

  const sensorSlots = samples.pressure.flatMap((column, slot) =>
    slot < MAX_SENSORS && column.used ? [{ pressure: column, sensor: samples.sensor[slot] }] : [],
  );
  const mappings = dc.tankSensorMappings.filter(
    ({ cylinderIndex }) => cylinderIndex >= 0 && cylinderIndex < nrCylinders,
  );

  let lastdepth = 0;
  let lasttime = 0;
  let lasttemp = 0;
  let nextEvent = 0;
  const eventTime = (): number => (nextEvent < events.length ? events[nextEvent].time : Infinity);
  while (eventTime() === 0) nextEvent += 1;

  for (let s = 0; s < samples.length; s += 1) {
    const sampleDepth = samples.depth.get(s);
    const sampleSac = samples.sac.get(s);
    let time = samples.time.get(s);
    let delta = time - lasttime;
    if (delta <= 0) {
      time = lasttime;
      delta = 1;
    }
    const insertEventsBefore = (end: number): void => {
      for (let at = eventTime(); at < end; at = eventTime()) {
        insertEntry(at, interpolate(lastdepth, sampleDepth, at - lasttime, delta), sampleSac);
        nextEvent += 1;
      }
    };
    const skipEventsAt = (at: number): void => {
      while (eventTime() === at) nextEvent += 1;
    };

    for (let offset = 10; offset < delta && lasttime + offset <= maxtime; offset += 10) {
      const at = lasttime + offset;
      insertEventsBefore(at);
      insertEntry(at, interpolate(lastdepth, sampleDepth, offset, delta), sampleSac);
      skipEventsAt(at);
    }
    insertEventsBefore(time);

    const i = nr;
    nr += 1;
    sec[i] = time;
    depth[i] = sampleDepth;
    addRunningSum(i);
    pi.stopdepth[i] = samples.stopdepth.get(s);
    pi.stoptime[i] = samples.stoptime.get(s);
    ndl[i] = samples.ndl.get(s);
    pi.tts[i] = samples.tts.get(s);
    pi.inDeco[i] = samples.inDeco.get(s);
    pi.cns[i] = samples.cns.get(s);
    pi.rbt[i] = samples.rbt.get(s);
    pi.heartbeat[i] = samples.heartbeat.get(s);
    bearing[i] = samples.bearing.get(s);
    sac[i] = sampleSac;
    lasttemp = samples.temperature.get(s) || lasttemp;
    pi.temperature[i] = lasttemp;
    if (isRebreather) {
      pi.o2pressure[i] = pi.o2setpoint[i] = samples.setpoint.get(s);
      for (let j = 0; j < MAX_O2_SENSORS; j += 1) {
        pi.o2sensor[i * MAX_O2_SENSORS + j] = samples.o2sensor[j].get(s);
      }
    } else {
      pi.po2[i] = samples.setpoint.get(s) / 1000.0;
    }
    for (const { sensorId, cylinderIndex } of mappings) {
      for (const slot of sensorSlots) {
        if (slot.sensor.get(s) === sensorId && slot.pressure.get(s)) {
          pi.sensorPressure[cylinderIndex + i * nrCylinders] = slot.pressure.get(s);
          break;
        }
      }
    }

    skipEventsAt(time);
    lasttime = time;
    lastdepth = sampleDepth;
    if (time > maxtime) break;
  }

  for (; nextEvent < events.length; nextEvent += 1) {
    const time = events[nextEvent].time;
    if (time > lasttime) {
      insertEntry(time, 0, 0);
      lasttime = time;
    }
  }

  // Two points after the end.
  sec[nr] = lasttime + 1;
  sec[nr + 1] = lasttime + 2;
  pi.nr = nr + 2;
  pi.recordedNdl = ndl.slice();
  return pi;
}

/** A setpoint set by an event holds until the next. */
function checkSetpointEvents(dc: DiveComputer, pi: PlotInfo): void {
  const changes = dc.events.filter((event) => event.name === 'SP change');
  if (changes.length === 0) return;
  let i = 0;
  const fill = (setpoint: number, end: number): void => {
    for (; i < pi.nr && pi.sec[i] <= end; i += 1) pi.o2pressure[i] = setpoint;
  };
  let setpoint = 0;
  for (const change of changes) {
    fill(setpoint, change.time);
    setpoint = change.value;
  }
  fill(setpoint, END_OF_TIME);
}

/** What the other computers know of a cylinder's pressure, if this one knows nothing. */
function populateSecondarySensorData(dc: DiveComputer, pi: PlotInfo): void {
  const { nr, nrCylinders, sensorPressure } = pi;
  // Counted, to tell a real sensor from a mere start and end pressure.
  const seen = new Int32Array(nrCylinders);
  for (let at = 0; at < nr * nrCylinders; at += 1) {
    if (sensorPressure[at]) seen[at % nrCylinders] += 1;
  }
  const mappings = dc.tankSensorMappings.filter(({ cylinderIndex }) => seen[cylinderIndex] < 3);
  if (mappings.length === 0) return;
  const { samples } = dc;
  const last = (nr - 1) * nrCylinders;
  // Every reading goes to the last point and not to that of its time, as in the core.
  for (let s = 0; s < samples.length; s += 1) {
    for (const { sensorId, cylinderIndex } of mappings) {
      for (let slot = 0; slot < MAX_SENSORS; slot += 1) {
        const pressure = samples.pressure[slot].get(s);
        if (pressure && samples.sensor[slot].get(s) === sensorId) {
          sensorPressure[cylinderIndex + last] = pressure;
          break;
        }
      }
    }
  }
}

/** The pressures that were entered by hand, where the gas changes say the cylinder was used. */
function setupGasSensorPressure(dive: Dive, dc: DiveComputer, pi: PlotInfo): void {
  const { nrCylinders } = pi;
  if (nrCylinders === 0) return;

  // The planner uses an index one past the last for the air at the surface.
  const count = nrCylinders + 1;
  const seen = new Array<boolean>(count).fill(false);
  const first = new Array<number>(count).fill(0);
  const last = new Array<number>(count).fill(END_OF_TIME);

  let prev = -1;
  const loop = new GasmixLoop(dive, dc);
  while (loop.hasNext()) {
    const [cylinder, time] = loop.nextCylinderIndex();
    if (cylinder < 0 || cylinder >= count) continue;
    if (prev >= 0) {
      last[prev] = time;
      if (!seen[cylinder]) first[cylinder] = time;
    }
    seen[cylinder] = true;
    prev = cylinder;
  }
  if (prev >= 0) last[prev] = END_OF_TIME;

  const addPlotPressure = (time: number, cylinder: number, pressure: number): void => {
    let i = 0;
    while (i < pi.nr - 1 && pi.sec[i] < time) i += 1;
    pi.sensorPressure[cylinder + i * nrCylinders] = pressure;
  };
  dive.cylinders.forEach(({ start, end }, i) => {
    if (!start || !end || start === end) return;
    // One that only another computer mentions is none of this one's.
    if (!seen[i] && dive.dcs.some((other) => hasGaschangeEvent(dive, other, i))) return;
    addPlotPressure(first[i], i, start);
    addPlotPressure(last[i], i, end);
  });

  for (const secondary of dive.dcs) {
    if (secondary !== dc) populateSecondarySensorData(secondary, pi);
  }
}

/**
 * The samples may leave out a sensor or the setpoint at times, and points were inserted.
 * Here each has its last known value, and the sensors settle on one pO2.
 */
function fillO2Values(dive: Dive, dc: DiveComputer, pi: PlotInfo): void {
  const loop = new CcrPo2Loop(dc);
  if (!loop.usesSensors()) {
    pi.o2pressure.fill(0);
    return;
  }
  for (let i = 0; i < pi.nr; i += 1) {
    pi.o2pressure[i] = loop.next(
      pi.o2sensor,
      pi.o2pressure[i],
      depthToMbar(dive, pi.depth[i]),
      i * MAX_O2_SENSORS,
    );
  }
}

// --- SAC ---------------------------------------------------------------------------

/**
 * ml per minute between two points, which have a pressure for each of `cylinders`, as do
 * all those in between. `atmSeconds` is the pressure times the time from each point to the next.
 */
function sacBetween(
  dive: Dive,
  pi: PlotInfo,
  first: number,
  last: number,
  cylinders: readonly number[],
  atmSeconds: Float64Array,
): number {
  if (first === last) return 0;
  let airuse = 0;
  for (const i of cylinders) {
    const cyl = dive.cylinders[i];
    const used =
      gasVolume(cyl, getPlotPressure(pi, first, i)) - gasVolume(cyl, getPlotPressure(pi, last, i));
    if (used > 0) airuse += used;
  }
  if (!airuse) return 0;

  let pressuretime = 0.0;
  for (let i = first; i < last; i += 1) pressuretime += atmSeconds[i];
  pressuretime /= 60;
  return lrint(airuse / pressuretime);
}

/**
 * For each point, how far back and how far on `holds` is true of every point: `holds` is from
 * `first[i]` up to but not including `i`, and from `i` up to but not including `end[i]`.
 */
function runsOf(
  count: number,
  holds: (idx: number) => boolean,
): { first: Int32Array; end: Int32Array } {
  const first = new Int32Array(count + 1);
  const end = new Int32Array(count + 1);
  for (let i = 0; i < count; i += 1) first[i + 1] = holds(i) ? first[i] : i + 1;
  end[count] = count;
  for (let i = count - 1; i >= 0; i -= 1) end[i] = holds(i) ? end[i + 1] : i;
  return { first, end };
}

/** The SAC rate at each point, averaged over a minute around it. */
function calculateSac(dive: Dive, dc: DiveComputer, pi: PlotInfo): void {
  const { nr, sec, depth, sac } = pi;
  if (pi.nrCylinders === 0) return;
  // The minute ends at the surface, and where a pressure is missing.
  const submerged = runsOf(
    nr - 1,
    (idx) => depth[idx] >= SURFACE_THRESHOLD || depth[idx + 1] >= SURFACE_THRESHOLD,
  );
  const pressureRuns = dive.cylinders.map((_, cylinder) =>
    runsOf(nr, (idx) => getPlotPressure(pi, idx, cylinder) !== 0),
  );

  const atmSeconds = new Float64Array(nr);
  for (let i = 0; i + 1 < nr; i += 1) {
    atmSeconds[i] = depthToAtm(dive, idiv(depth[i] + depth[i + 1], 2)) * (sec[i + 1] - sec[i]);
  }

  let gasmix: GasMix = GASMIX_INVALID;
  /** Those that hold the gas being breathed. */
  let matching: number[] = [];
  const loop = new GasmixLoop(dive, dc);
  for (let i = 0; i < nr; i += 1) {
    const newmix = loop.at(sec[i])[0];
    // An invalid mix is not the same as itself, but matches no cylinder either way.
    if (newmix !== gasmix && !sameGasmix(newmix, gasmix)) {
      gasmix = newmix;
      matching = [];
      if (!gasmixIsInvalid(gasmix)) {
        dive.cylinders.forEach((cyl, index) => {
          if (sameGasmix(gasmix, cyl.gasmix)) matching.push(index);
        });
      }
    }
    if (sac[i] || matching.length === 0) continue;

    const cylinders = matching.filter((cylinder) => getPlotPressure(pi, i, cylinder));
    if (cylinders.length === 0) continue;

    // Half a minute back.
    let earliest = submerged.first[i];
    for (const cylinder of cylinders) {
      earliest = Math.max(earliest, pressureRuns[cylinder].first[i]);
    }
    let first = i;
    while (first > earliest && sec[first - 1] >= sec[i] - 30) first -= 1;

    // And a minute on from there. The core looks for a pressure one point too far ahead.
    let latest = Math.min(nr - 2, submerged.end[first]);
    for (const cylinder of cylinders) {
      latest = Math.min(latest, pressureRuns[cylinder].end[Math.min(first + 2, nr)] - 2);
    }
    let last = first;
    while (last < latest && sec[last + 1] <= sec[first] + 60) last += 1;
    sac[i] = sacBetween(dive, pi, first, last, cylinders, atmSeconds);
  }
}

// --- Deco ----------------------------------------------------------------------------

const roundUp = (x: number, y: number): number => idiv(x + y - 1, y) * y;

const isFreeOfHelium = (ds: DecoState, gasmix: GasMix): boolean =>
  gasmix.he === 0 && ds.tissueHeSat.every((pressure) => pressure === 0);

/**
 * After how many steps at one depth there is a ceiling, `maxSteps` if not before that. The
 * core adds one step after the other. But without helium a tissue only ever moves towards the
 * pressure it breathes, so that a ceiling once there stays, and one long segment loads it as
 * much as many short ones. So a search finds the step with 7 segments instead of 120. This is
 * what most of the time of a profile would go into.
 */
function firstStepIntoDeco(
  ds: DecoState,
  maxSteps: number,
  needsStopAfter: (steps: number) => boolean,
): number {
  const n2Before = ds.tissueN2Sat.slice();
  const gfLowPressureBefore = ds.gfLowPressureThisDive;
  let without = 0;
  let first = maxSteps;
  // Few dives come near their limit, so the whole time is a good first guess.
  let steps = maxSteps - 1;
  while (without + 1 < first) {
    ds.tissueN2Sat.set(n2Before);
    ds.gfLowPressureThisDive = gfLowPressureBefore;
    if (needsStopAfter(steps)) first = steps;
    else without = steps;
    steps = (without + first) >> 1;
  }
  return first;
}

/** The time to the surface, or how long the diver can stay, from the tissues as in `ds`. */
function calculateNdlTts(
  ds: DecoState,
  dive: Dive,
  pi: PlotInfo,
  i: number,
  gasmix: GasMix,
  surfacePressure: number,
  divemode: DiveMode,
  inPlanner: boolean,
): void {
  const timeStepsize = 60;
  const decoStepsize = mOrFt(3, 10);
  const entryDepth = pi.depth[i];
  const o2pressure = pi.o2pressure[i];
  // C++ divides by 0 if there is a ceiling at second 0, which its phones answer with 0.
  const avgDepth = pi.sec[i] ? idiv(pi.runningSum[i], pi.sec[i]) : 0;
  const ceilingAt = (bar: number): number =>
    decoAllowedDepth(tissueToleranceCalc(ds, dive, bar, inPlanner), surfacePressure, dive, true);

  let ascentDepth = entryDepth;
  let bar = depthToBar(dive, ascentDepth);
  let nextStop = roundUp(ceilingAt(bar), decoStepsize);
  let tts = 0;
  pi.ttsCalc[i] = 0;

  if (nextStop <= 0) {
    // For less than 3 m it would take forever.
    if (entryDepth < 3000) {
      pi.ndl[i] = MAX_PROFILE_DECO;
      return;
    }
    /** Stays for some more steps. Whether there is a ceiling then. */
    const needsStopAfter = (steps: number): boolean => {
      const time = steps * timeStepsize;
      addSegment(ds, bar, gasmix, time, o2pressure, divemode, prefs.bottomsac, inPlanner);
      return ceilingAt(bar) > 0;
    };
    const maxSteps = MAX_PROFILE_DECO / timeStepsize;
    let ndl = pi.ndlCalc[i];
    if (prefDecoMode(inPlanner) !== DecoMode.VPMB && isFreeOfHelium(ds, gasmix)) {
      ndl += timeStepsize * firstStepIntoDeco(ds, maxSteps, needsStopAfter);
    } else {
      while (ndl < MAX_PROFILE_DECO) {
        ndl += timeStepsize;
        if (needsStopAfter(1)) break;
      }
    }
    pi.ndlCalc[i] = ndl;
    return;
  }

  pi.inDecoCalc[i] = 1;
  const stay = (seconds: number): void =>
    addSegment(ds, bar, gasmix, seconds, o2pressure, divemode, prefs.decosac, inPlanner);
  const ascendOneSecond = (): void => {
    ascentDepth -= ascentVelocity(ascentDepth, avgDepth, 0);
    bar = depthToBar(dive, ascentDepth);
    tts += 1;
  };

  // Up to the first stop, which may move up in the meantime.
  while (ascentDepth > nextStop) {
    stay(1);
    nextStop = roundUp(ceilingAt(bar), decoStepsize);
    ascendOneSecond();
  }
  const firstStop = nextStop;
  ascentDepth = nextStop;
  bar = depthToBar(dive, ascentDepth);
  let firstStopTime = 0;
  nextStop -= decoStepsize;

  while (nextStop >= 0) {
    if (ascentDepth === firstStop) firstStopTime += timeStepsize;
    tts += timeStepsize;
    if (tts > MAX_PROFILE_DECO) break;
    stay(timeStepsize);
    if (ceilingAt(bar) <= nextStop) {
      while (ascentDepth > nextStop) {
        stay(1);
        ascendOneSecond();
      }
      ascentDepth = nextStop;
      bar = depthToBar(dive, ascentDepth);
      nextStop -= decoStepsize;
    }
  }
  pi.ttsCalc[i] = tts;
  pi.stoptimeCalc[i] = firstStopTime;
  pi.stopdepthCalc[i] = firstStop;
}

/** Of the leading tissue: how far it is from the ambient pressure to its M value. */
function currentGradientFactor(ds: DecoState, ambpressure: number): number {
  const a = ds.buehlmannInertgasA;
  const b = ds.buehlmannInertgasB;
  const saturation = ds.tissueInertgasSaturation;
  let result = 0.0;
  for (let ci = 0; ci < TISSUES; ci += 1) {
    const mValue = a[ci] + ambpressure / b[ci];
    const gf = (saturation[ci] - ambpressure) / (mValue - ambpressure);
    if (gf > result) result = gf;
  }
  return result;
}

/** What each tissue tolerates at point `i`, and how loaded it is. */
function fillTissues(
  ds: DecoState,
  dive: Dive,
  surfacePressure: number,
  pi: PlotInfo,
  i: number,
  ceilings: Int32Array,
  percentages: Int32Array,
): void {
  const ambpressure = pi.ambpressure[i];
  for (let ci = 0; ci < TISSUES; ci += 1) {
    const at = i * TISSUES + ci;
    const saturation = ds.tissueInertgasSaturation[ci];
    ceilings[at] = decoAllowedDepth(ds.toleratedByTissue[ci], surfacePressure, dive, true);
    if (saturation < ambpressure) {
      percentages[at] = lrint((saturation / ambpressure) * AMB_PERCENTAGE);
    } else {
      const mValue = ds.buehlmannInertgasA[ci] + ambpressure / ds.buehlmannInertgasB[ci];
      const gf = (saturation - ambpressure) / (mValue - ambpressure);
      percentages[at] = lrint(AMB_PERCENTAGE + gf * (100.0 - AMB_PERCENTAGE));
    }
  }
}

/**
 * Takes the tissues, as the dives before left them in `ds`, through the dive.
 *
 * With VPM-B the gradients depend on the deco time, which depends on the gradients. So
 * outside of the planner, which knows it, this repeats until the two agree: once or twice,
 * and ten times at most.
 */
function calculateDecoInformation(
  ds: DecoState,
  plannerDs: DecoState | null,
  dive: Dive,
  dc: DiveComputer,
  pi: PlotInfo,
): void {
  const { nr, sec, depth, ceiling } = pi;
  const inPlanner = plannerDs !== null;
  const vpmb = prefDecoMode(inPlanner) === DecoMode.VPMB;
  const iterates = vpmb && !inPlanner;
  // As every ambient pressure, by the first computer and not by the one that is plotted.
  const surfacePressure = getSurfacePressure(dive) / 1000.0;
  // The core hands these over in bar / 1000, and the results depend on it.
  const nextGradient = (): void =>
    vpmbNextGradient(ds, ds.decoTime, surfacePressure / 1000.0, inPlanner);
  const ceilingAt = (bar: number, smooth: boolean): number =>
    decoAllowedDepth(tissueToleranceCalc(ds, dive, bar, inPlanner), surfacePressure, dive, smooth);

  ds.decoTime = plannerDs ? plannerDs.decoTime : 0;
  ds.firstCeilingPressure = plannerDs ? plannerDs.firstCeilingPressure : 0;
  const initial = new DecoStateCache();
  if (vpmb) initial.cache(ds);
  const beforeNdl = new DecoStateCache();

  let firstIteration = true;
  let prevDecoTime = 10000000;
  let timeDeepCeiling = 0;
  for (
    let iteration = 0;
    iteration < 10 && Math.abs(prevDecoTime - ds.decoTime) >= 30;
    iteration += 1
  ) {
    let firstCeiling = 0;
    let lastCeiling = 0;
    let lastNdlTtsCalcTime = 0;
    let finalTts = 0;
    let timeClearCeiling = 0;
    if (vpmb) ds.firstCeilingPressure = depthToMbar(dive, firstCeiling);

    const loopGas = new GasmixLoop(dive, dc);
    const loopMode = new DivemodeLoop(dc);

    // Before the start there is only what the dives before left behind.
    pi.ambpressure[0] = depthToBar(dive, depth[0]);
    tissueToleranceCalc(ds, dive, pi.ambpressure[0], inPlanner);
    pi.surfaceGf[0] = surfaceGradientFactor(ds, surfacePressure);
    pi.currentGf[0] = currentGradientFactor(ds, pi.ambpressure[0]);

    for (let i = 1; i < nr; i += 1) {
      const [divemode, , gasmix] = getDiveStatusAt(dive, dc, sec[i], loopMode, loopGas);
      const ambpressure = depthToBar(dive, depth[i]);
      pi.ambpressure[i] = ambpressure;
      pi.gfline[i] = getGf(ds, ambpressure, dive) * (100.0 - AMB_PERCENTAGE) + AMB_PERCENTAGE;

      const t0 = Math.min(sec[i - 1], sec[i]);
      const t1 = Math.max(sec[i - 1], sec[i]);
      if (t0 === t1) {
        ceiling[i] = ceiling[i - 1];
      } else {
        let stepsize = Math.min(20, t1 - t0);
        for (let j = t0 + stepsize; j <= t1; j += stepsize) {
          const at = interpolate(depth[i - 1], depth[i], j - t0, t1 - t0);
          addSegment(
            ds,
            depthToBar(dive, at),
            gasmix,
            stepsize,
            pi.o2pressure[i],
            divemode,
            pi.sac[i],
            inPlanner,
          );
          pi.icdWarning[i] = ds.icdWarning ? 1 : 0;
          if (t1 - j < stepsize && j < t1) stepsize = t1 - j;
        }

        // The gradients follow until the ascent begins.
        if (vpmb && lastCeiling >= firstCeiling && firstIteration) {
          nuclearRegeneration(ds, t1);
          vpmbStartGradient(ds);
          if (inPlanner) nextGradient();
        }
        ceiling[i] = ceilingAt(ambpressure, !prefs.calcceiling3m);
        const currentCeiling = prefs.calcceiling3m ? ceilingAt(ambpressure, true) : ceiling[i];
        lastCeiling = currentCeiling;

        if (vpmb) {
          // The deepest ceiling counts as the first one.
          if (
            currentCeiling >= firstCeiling ||
            (timeDeepCeiling === t0 && depth[i] === depth[i - 1])
          ) {
            timeDeepCeiling = t1;
            firstCeiling = currentCeiling;
            ds.firstCeilingPressure = depthToMbar(dive, firstCeiling);
            if (firstIteration) {
              nuclearRegeneration(ds, t1);
              vpmbStartGradient(ds);
              // What remains of the dive is a good guess for the deco time, but it has to be
              // too long a one for this to converge.
              if (!inPlanner) ds.decoTime = pi.maxtime - t1 + 1800;
              nextGradient();
            }
          }
          if (currentCeiling > 0) timeClearCeiling = 0;
          else if (timeClearCeiling === 0 && t1 > timeDeepCeiling) timeClearCeiling = t1;
        }
      }

      pi.surfaceGf[i] = surfaceGradientFactor(ds, surfacePressure);
      pi.currentGf[i] = currentGradientFactor(ds, ambpressure);
      if (pi.ceilings && pi.percentages) {
        fillTissues(ds, dive, surfacePressure, pi, i, pi.ceilings, pi.percentages);
      }
      if (inPlanner && !pi.waypointAboveCeiling) {
        markWaypointAboveCeiling(ds, dive, surfacePressure, pi, i);
      }

      // With VPM-B the last point decides on whether to go on.
      const isLast = i === nr - 1;
      if (!(prefs.calcndltts && (!iterates || !firstIteration)) && !(iterates && isLast)) continue;
      if (sec[i] - lastNdlTtsCalcTime < 30 && !isLast) {
        pi.stoptimeCalc[i] = pi.stoptimeCalc[i - 1];
        pi.stopdepthCalc[i] = pi.stopdepthCalc[i - 1];
        pi.ttsCalc[i] = pi.ttsCalc[i - 1];
        pi.ndlCalc[i] = pi.ndlCalc[i - 1];
        continue;
      }
      lastNdlTtsCalcTime = sec[i];
      beforeNdl.cache(ds);
      calculateNdlTts(ds, dive, pi, i, gasmix, surfacePressure, divemode, inPlanner);
      if (iterates && isLast) finalTts = pi.ttsCalc[i];
      beforeNdl.restore(ds, vpmb);
    }

    if (!iterates) return;
    prevDecoTime = ds.decoTime;
    if (finalTts > 0) {
      ds.decoTime = lastNdlTtsCalcTime + finalTts - timeDeepCeiling;
    } else if (timeClearCeiling > 0) {
      // As in the planner the deco ends after the ascent from 3 m (20 s) at the end of a
      // minute, and begins some 20 s before the deepest ceiling.
      ds.decoTime = roundUp(timeClearCeiling - timeDeepCeiling + 20, 60) + 20;
    }
    nextGradient();
    firstIteration = false;
    const { decoTime } = ds;
    initial.restore(ds, true);
    ds.decoTime = decoTime;
  }
}

/** An event into the planned dive itself, for the first point that breaks the ceiling. */
function markWaypointAboveCeiling(
  ds: DecoState,
  dive: Dive,
  surfacePressure: number,
  pi: PlotInfo,
  i: number,
): void {
  let tolerated = 0;
  for (let ci = 0; ci < TISSUES; ci += 1) {
    tolerated = Math.max(tolerated, ds.toleratedByTissue[ci]);
  }
  const maxCeiling = decoAllowedDepth(tolerated, surfacePressure, dive, true);
  // A few centimetres are nothing to shout about.
  if (pi.depth[i] >= maxCeiling - 100 || pi.sec[i] <= 0) return;
  addEvent(
    dive.dcs[0],
    pi.sec[i],
    SampleEvent.CEILING,
    -1,
    idiv(maxCeiling, 1000),
    'planned waypoint above ceiling',
  );
  pi.waypointAboveCeiling = true;
}

// --- Gas and speed -------------------------------------------------------------------

function calculateGasInformation(dive: Dive, dc: DiveComputer, pi: PlotInfo): void {
  const loopGas = new GasmixLoop(dive, dc);
  const loopMode = new DivemodeLoop(dc);
  const modPo2 = toInt(prefs.modpO2 * 1000);
  const depthAt = (mbar: number): number => Math.max(0, mbarToDepth(dive, lrint(mbar)));
  let modMix: GasMix | undefined;
  let mod = 0;

  for (let i = 1; i < pi.nr; i += 1) {
    const depth = pi.depth[i];
    const [divemode, , gasmix] = getDiveStatusAt(dive, dc, pi.sec[i], loopMode, loopGas);
    const mbar = depthToMbarf(dive, depth);
    const amb = lrint(mbar) / 1000.0;
    const { o2, n2, he } = fillPressures(
      amb,
      gasmix,
      divemode === DiveMode.OC ? 0.0 : pi.o2pressure[i] / 1000.0,
      divemode,
    );
    pi.po2[i] = o2;
    pi.pn2[i] = n2;
    pi.phe[i] = he;
    // What the gas would have open circuit, with sensors or without.
    if (dc.divemode === DiveMode.PSCR) {
      pi.scrOcPo2[i] = idiv(lrint(mbar) * getO2(gasmix), 1000);
    }
    if (gasmix !== modMix) {
      modMix = gasmix;
      mod = Math.max(0, gasMod(dive, gasmix, modPo2, 1));
    }
    pi.mod[i] = mod;
    // From the partial pressures, so that it is the same for open and closed circuit. END
    // counts O2 and N2 as narcotic, EAD only N2, which has the trace gases of air in it.
    const fn2 = (1000.0 * n2) / amb;
    const fhe = (1000.0 * he) / amb;
    pi.end[i] = depthAt((mbar * (1000 - fhe)) / 1000.0);
    pi.ead[i] = depthAt((mbar * fn2) / (1000 - O2_IN_AIR));
    pi.eadd[i] = depthAt(
      ((mbar * ((o2 / amb) * O2_DENSITY + (n2 / amb) * N2_DENSITY + (he / amb) * HE_DENSITY)) /
        (O2_IN_AIR * O2_DENSITY + N2_IN_AIR * N2_DENSITY)) *
        1000,
    );
    pi.density[i] = (o2 * O2_DENSITY + he * HE_DENSITY + n2 * N2_DENSITY) / 1000.0;
  }
}

/** By mm per second, down being positive. Up to 60 ft/min in either direction are fine. */
function velocityOf(speed: number): Velocity {
  if (speed < -304) return Velocity.CRAZY;
  if (speed < -152) return Velocity.FAST;
  if (speed < -76) return Velocity.MODERATE;
  if (speed < -25) return Velocity.SLOW;
  // It is hard to find data for the descent, but about twice the ascent rate seems usual.
  if (speed < 25) return Velocity.STABLE;
  if (speed < 152) return Velocity.SLOW;
  if (speed < 304) return Velocity.MODERATE;
  if (speed < 507) return Velocity.FAST;
  return Velocity.CRAZY;
}

/** The smoothed depth, over five points, and the vertical speed, over up to 15 s. */
function analyzePlotInfo(pi: PlotInfo): void {
  const { nr, sec, depth } = pi;
  for (let i = 2; i < nr; i += 1) {
    if (i + 2 < nr) {
      pi.smoothed[i] = idiv(
        depth[i - 2] + depth[i - 1] * 2 + depth[i] * 3 + depth[i + 1] * 2 + depth[i + 2] + 4,
        9,
      );
    }
    const time = sec[i] - sec[i - 1];
    if (!time) continue;
    pi.speed[i] = idiv(depth[i] - depth[i - 1], time);
    let velocity = velocityOf(pi.speed[i]);
    if (time < 15 && velocity < Velocity.FAST) {
      let past = i - 2;
      while (past > 0 && sec[i] - sec[past] < 15) past -= 1;
      velocity = velocityOf(idiv(depth[i] - depth[past], sec[i] - sec[past]));
    }
    pi.velocity[i] = velocity;
  }
}

export type PlotOptions = {
  /** The dives whose nitrogen the diver starts with. The logbook's unless given. */
  dives?: Dive[];
  /** Fills `ceilings` and `percentages`, which only the export of the profile reads. */
  tissues?: boolean;
};

/** `plannerDs` is the state of the planner that `dive` is from, null for any other dive. */
export function createPlotInfoNew(
  dive: Dive,
  dc: DiveComputer,
  plannerDs: DecoState | null,
  options: PlotOptions = {},
): PlotInfo {
  const inPlanner = plannerDs !== null;
  const ds = new DecoState();
  initDecompression(options.dives ?? state.log.dives, ds, dive, inPlanner);

  const pi = populatePlotEntries(dive, dc, calculateMaxLimits(dive, dc, inPlanner));
  const { o2, he } = getMaximalGas(dive);
  if (dc.divemode === DiveMode.FREEDIVE) pi.diveType = PlotDiveType.FREEDIVING;
  else if (he > 0) pi.diveType = PlotDiveType.TRIMIX;
  else if (o2) pi.diveType = PlotDiveType.NITROX;

  checkSetpointEvents(dc, pi);
  setupGasSensorPressure(dive, dc, pi);
  for (let cylinder = 0; cylinder < pi.nrCylinders; cylinder += 1) {
    populatePressureInformation(dive, dc, pi, cylinder);
  }
  fillO2Values(dive, dc, pi);
  calculateSac(dive, dc, pi);
  if (options.tissues) {
    pi.ceilings = new Int32Array(pi.nr * TISSUES);
    pi.percentages = new Int32Array(pi.nr * TISSUES);
  }
  calculateDecoInformation(ds, plannerDs, dive, dc, pi);
  calculateGasInformation(dive, dc, pi);
  pi.meandepth = dive.dcs[0].meandepth;
  analyzePlotInfo(pi);
  return pi;
}

/**
 * Overwrites what `pi` has of deco with what it would be after other dives. The rest of a plot
 * does not depend on them, so this is cheaper than a second one.
 */
export function replayDeco(pi: PlotInfo, dive: Dive, dc: DiveComputer, dives: Dive[]): void {
  const { icdWarning, inDecoCalc, ndlCalc, ttsCalc, stoptimeCalc, stopdepthCalc } = pi;
  for (const column of [icdWarning, inDecoCalc, ndlCalc, ttsCalc, stoptimeCalc, stopdepthCalc]) {
    column.fill(0);
  }
  const ds = new DecoState();
  initDecompression(dives, ds, dive, false);
  calculateDecoInformation(ds, null, dive, dc, pi);
}

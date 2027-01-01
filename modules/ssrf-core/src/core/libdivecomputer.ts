// AI-generated (Claude)
// Port of core/libdivecomputer.cpp, as far as it is not about the device itself: what becomes
// of a dive that libdivecomputer has parsed, which dives are known already, and the fingerprint
// that lets the next download stop early. The rest, which is opening the device and running
// libdivecomputer, stays native (dc/download.cpp) and hands each dive over as a DcDive.
//
// Left out, as the app reaches none of it: libdc_buffer_parser(), for the binary logs of other
// programs, and every transport other than Bluetooth LE.

import {
  addEvent,
  addExtraData,
  calculateStringHash,
  matchOneDc,
  prepareSample,
  sameIgnoringCase,
  usedPressureSlots,
} from './divecomputer';
import { createFingerprintNode, getFingerprintData } from './device';
import { hasDive, recordDive } from './divelist';
import { addDiveToSite, unregisterDiveFromDiveSite } from './divesite';
import { createSite } from './divesitetable';
import { calculateDecoSwitchDepth, fillDefaultCylinder, gasVolume } from './equipment';
import { reportError } from './errors';
import { isGaschange } from './event';
import { formatFixed, getDiveDateString } from './format';
import { DiveMode, GASMIX_AIR, gasmixIsInvalid, getHe, getO2, type GasMix } from './gas';
import { coreFiles } from './host';
import {
  Cylinder,
  CylinderUse,
  Dive,
  DiveLog,
  SampleEvent,
  state,
  STRING_KEY_TIMEZONE_OFFSET,
  SURFACE_THRESHOLD,
  type DiveComputer,
} from './model';
import { lrint, toInt } from './numeric';
import { parseLocation } from './parse-xml';
import { prefs } from './prefs';
import { DC_REPORTED_PPO2, MAX_O2_SENSORS } from './samples';
import { sha1Uint32 } from './sha1';
import { nearly0 } from './subsurface-float';
import { guessTankGasmixes, type TankGasSample } from './tankgasguess';
import { utcMktime } from './time';
import {
  cToMkelvin,
  createLocation,
  cuftToL,
  FRESHWATER_SALINITY,
  mbarToAtm,
  mlToCuft,
  O2_IN_AIR,
  SEAWATER_SALINITY,
  ZERO_C_IN_MKELVIN,
  type Location,
} from './units';

export { calculateStringHash };

// --- What the native side says -------------------------------------------------------

/** dc_sample_type_t */
export enum DcSample {
  TIME,
  DEPTH,
  PRESSURE,
  TEMPERATURE,
  EVENT,
  RBT,
  HEARTBEAT,
  BEARING,
  VENDOR,
  SETPOINT,
  PPO2,
  CNS,
  DECO,
  GASMIX,
  TTS,
  LOCATION,
}

/** dc_deco_type_t */
enum DcDeco {
  NDL,
  SAFETYSTOP,
  DECOSTOP,
  DEEPSTOP,
}

/** dc_usage_t, of a gas mix */
enum DcGasUsage {
  NONE,
  OXYGEN,
  DILUENT,
  OPEN_CIRCUIT,
}

/** dc_tank_usage_t */
export enum DcTankUsage {
  NONE,
  SIDEMOUNT,
  INCLUDED,
  EXCLUDED,
}

/** dc_tankinfo_t */
const DC_TANKINFO_IMPERIAL = 2;
/** dc_water_t */
const DC_WATER_FRESH = 0;

/** dc_divemode_t: freedive, gauge, open circuit, CCR, semi-closed */
const DIVEMODES = [DiveMode.FREEDIVE, DiveMode.OC, DiveMode.OC, DiveMode.CCR, DiveMode.PSCR];

/** A number that is none (NaN, infinity) arrives as null, and counts as 0. */
type DcNumber = number | null;

/** [oxygen, helium, DcGasUsage], the first two as fractions. Null if it could not be read. */
export type DcGas = [DcNumber, DcNumber, number] | null;
/** [gas mix or -1, type, l, working pressure, begin, end, DcTankUsage], the pressures in bar. */
export type DcTank = [number, number, DcNumber, DcNumber, DcNumber, DcNumber, number] | null;

/** All that libdivecomputer's parser says of a dive. Described in dc/dive-json.h. */
export type DcDive = {
  /** hex */
  fingerprint: string;
  parserError?: string;
  /** Year, month, day, hour, minute, second, and seconds east of UTC or null. */
  datetime?: [number, number, number, number, number, number, number | null];
  divetime?: number;
  maxdepth?: DcNumber;
  temperatureSurface?: DcNumber;
  temperatureMaximum?: DcNumber;
  temperatureMinimum?: DcNumber;
  gases?: DcGas[];
  salinity?: [number, DcNumber];
  atmospheric?: DcNumber;
  location?: [DcNumber, DcNumber];
  strings?: [string, string][];
  divemode?: number;
  tanks?: DcTank[];
  samples?: DcNumber[];
  eventNames?: string[];
  /** The fields whose parsing failed, and why. */
  failed?: Record<string, string>;
};

/** How many numbers follow each type in `samples`. */
const SAMPLE_SIZE: Record<DcSample, number> = {
  [DcSample.TIME]: 1,
  [DcSample.DEPTH]: 1,
  [DcSample.PRESSURE]: 2,
  [DcSample.TEMPERATURE]: 1,
  [DcSample.EVENT]: 5,
  [DcSample.RBT]: 1,
  [DcSample.HEARTBEAT]: 1,
  [DcSample.BEARING]: 1,
  [DcSample.VENDOR]: 0,
  [DcSample.SETPOINT]: 1,
  [DcSample.PPO2]: 2,
  [DcSample.CNS]: 1,
  [DcSample.DECO]: 4,
  [DcSample.GASMIX]: 1,
  [DcSample.TTS]: 1,
  [DcSample.LOCATION]: 2,
};

// --- The download --------------------------------------------------------------------

/** device_data_t: one download, and how far it has come. */
export class DeviceData {
  /** Vendor and product. */
  model: string;
  /** From the device itself (DC_EVENT_DEVINFO). */
  serial: number;
  firmware: number;
  readonly force: boolean;
  /** Where the fingerprints are kept, '' for nowhere. */
  readonly directory: string;
  /** What the dives go into. */
  log = new DiveLog();
  /** Of the newest dive, which is the first to come. */
  fingerprint: { raw: Uint8Array; deviceId: number; diveId: number } | null = null;
  /** How many dives have come, for the messages. */
  diveNumber = 0;
  /** One doubtful gas mix is as good as all of them. */
  warnedOfGas = false;

  constructor(
    public vendor: string,
    public product: string,
    options: { force?: boolean; directory?: string; serial?: number; firmware?: number },
  ) {
    this.model = `${vendor} ${product}`;
    this.force = options.force ?? false;
    this.directory = options.directory ?? '';
    this.serial = options.serial ?? 0;
    this.firmware = options.firmware ?? 0;
  }

  /** What the device says it is, which may be more exact than what was picked. */
  identify(vendor: string, product: string, serial: number, firmware: number): void {
    this.vendor = vendor;
    this.product = product;
    this.model = `${vendor} ${product}`;
    this.serial = serial;
    this.firmware = firmware;
  }
}

/** Where a message about the progress goes. */
export type Say = (text: string) => void;

/** The id of a dive from its fingerprint. 0 for none. */
export const calculateDiveid = (fingerprint: Uint8Array): number =>
  fingerprint.length === 0 ? 0 : sha1Uint32(fingerprint);

export function bytesFromHex(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length >> 1);
  for (let i = 0; i < bytes.length; i += 1) {
    bytes[i] = Number.parseInt(hex.slice(2 * i, 2 * i + 2), 16);
  }
  return bytes;
}

export const hexFromBytes = (bytes: Uint8Array): string =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');

// --- Gas mixes and tanks ----------------------------------------------------------------

/** The one with the lower O2 or, if equal, the higher He, which stands for the deeper MOD. */
function getDeeperGasmix(mixA: GasMix, mixB: GasMix): GasMix {
  const a = gasmixIsInvalid(mixA) ? GASMIX_AIR : mixA;
  const b = gasmixIsInvalid(mixB) ? GASMIX_AIR : mixB;
  if (getO2(a) !== getO2(b)) return getO2(a) < getO2(b) ? a : b;
  return getHe(a) < getHe(b) ? b : a;
}

/** The use of a cylinder from that of its gas mix, and from what the computer says of the tank. */
export function cylinderUseFromTankUsage(
  currentUse: CylinderUse,
  tankUsage: DcTankUsage,
  divemode: DiveMode,
  ngases: number,
  ntanks: number,
): CylinderUse {
  // A watched or a buddy's tank is never the diver's own gas.
  if (tankUsage === DcTankUsage.EXCLUDED) return CylinderUse.NOT_USED;
  // The second of a sidemount pair has no gas mix of its own, and is breathed all the same.
  // Garmin has the second flag on both.
  const paired = tankUsage === DcTankUsage.SIDEMOUNT || tankUsage === DcTankUsage.INCLUDED;
  if (
    paired &&
    divemode === DiveMode.OC &&
    ngases === 1 &&
    ntanks === 2 &&
    currentUse === CylinderUse.NOT_USED
  ) {
    return CylinderUse.OC_GAS;
  }
  return currentUse;
}

const isGasOf = (gasmix: number, ngases: number): boolean => gasmix >= 0 && gasmix < ngases;

/** Whether any tank has a gas mix other than the one at the same index. */
export const tanksLinkedToGasmixes = (tankGasmix: readonly number[], ngases: number): boolean =>
  tankGasmix.some((gasmix, tank) => isGasOf(gasmix, ngases) && gasmix !== tank);

/** The gas mix and the tank of a cylinder, -1 for none. */
export type CylinderSource = { gasmix: number; tank: number };

/**
 * Without links, gas mixes and tanks are matched by position. With links, cylinder i is tank i
 * with its gas mix, and the gas mixes without a tank follow. A tank without a link then has no
 * gas mix, as the two orders are evidently unrelated. Either way cylinder i is tank i, because
 * the pressure samples identify tanks by index.
 */
export function matchTanksToGasmixes(
  tankGasmix: readonly number[],
  ngases: number,
): CylinderSource[] {
  const ntanks = tankGasmix.length;
  if (!tanksLinkedToGasmixes(tankGasmix, ngases)) {
    return Array.from({ length: Math.max(ngases, ntanks) }, (_, i) => ({
      gasmix: i < ngases ? i : -1,
      tank: i < ntanks ? i : -1,
    }));
  }
  const cylinders = tankGasmix.map((gasmix, tank) => ({
    gasmix: isGasOf(gasmix, ngases) ? gasmix : -1,
    tank,
  }));
  for (let gasmix = 0; gasmix < ngases; gasmix += 1) {
    if (!tankGasmix.includes(gasmix)) cylinders.push({ gasmix, tank: -1 });
  }
  return cylinders;
}

/**
 * The cylinder of each gas mix (-1 for none), for the gas changes, which name the gas mix. Of
 * several, the first that is used, or else the first. Without `used` all are.
 */
export function gasmixCylinders(
  cylinders: readonly CylinderSource[],
  ngases: number,
  used?: readonly boolean[],
): number[] {
  return Array.from({ length: ngases }, (_, gasmix) => {
    const first = cylinders.findIndex((c) => c.gasmix === gasmix);
    if (!used) return first;
    const firstUsed = cylinders.findIndex((c, i) => c.gasmix === gasmix && used[i]);
    return firstUsed >= 0 ? firstUsed : first;
  });
}

/** The gas mix in use and the tank pressures at each sample. */
function traceTankGases(samples: readonly DcNumber[], ntanks: number): TankGasSample[] {
  const trace: TankGasSample[] = [];
  let gasmix = -1;
  for (let i = 0; i < samples.length; i += 1 + SAMPLE_SIZE[samples[i] as DcSample]) {
    const last = trace[trace.length - 1];
    switch (samples[i] as DcSample) {
      case DcSample.TIME:
        trace.push({ gasmix, pressure: new Array<number>(ntanks).fill(0) });
        break;
      case DcSample.GASMIX:
        gasmix = samples[i + 1] ?? -1;
        if (last) last.gasmix = gasmix;
        break;
      case DcSample.PRESSURE: {
        const tank = samples[i + 1] ?? -1;
        const bar = samples[i + 2] ?? 0;
        // What is no plausible pressure, e.g. from a counter that ran past zero, would look
        // like a huge drop or rise.
        if (last && tank >= 0 && tank < ntanks && bar > 0 && bar < 1000) {
          last.pressure[tank] = lrint(bar * 1000);
        }
        break;
      }
    }
  }
  return trace;
}

/**
 * The links with the guesses added, or null if that changes nothing. What the computer links
 * stays, and the tanks it excludes are left out. Guesses that only confirm the order of the
 * tanks do not count: the tanks without one then keep the gas mix at their index too.
 */
export function applyTankGasGuesses(
  tankGasmix: readonly number[],
  guess: readonly number[],
  tankUsage: readonly DcTankUsage[],
  ngases: number,
): number[] | null {
  const result = tankGasmix.map((gasmix, tank) =>
    gasmix < 0 && tankUsage[tank] !== DcTankUsage.EXCLUDED ? (guess[tank] ?? gasmix) : gasmix,
  );
  const same = result.every((gasmix, tank) => gasmix === tankGasmix[tank]);
  return same || !tanksLinkedToGasmixes(result, ngases) ? null : result;
}

/** The gas mix each tank is linked to, by the computer or, if the user wants it, by a guess. */
function linksOfTanks(
  dive: Dive,
  from: DcDive,
  tanks: readonly DcTank[],
  ngases: number,
): number[] {
  const links = tanks.map((tank, i) => {
    const gasmix = tank ? tank[0] : -1;
    if (gasmix < 0 || gasmix < ngases) return gasmix;
    if (gasmix !== i) reportError(`gasmix ${gasmix} for tank ${i} doesn't exist`);
    return -1;
  });
  const dc = dive.dcs[0];
  if (!prefs.guessTankGasmixes || dc.divemode !== DiveMode.OC || ngases === 0) return links;
  if (!links.includes(-1)) return links;
  const usage = tanks.map((tank) => (tank ? tank[6] : DcTankUsage.NONE));
  const guess = guessTankGasmixes(
    traceTankGases(from.samples ?? [], tanks.length),
    usage.map((u) => u === DcTankUsage.SIDEMOUNT),
    ngases,
  );
  const guessed = applyTankGasGuesses(links, guess, usage, ngases);
  if (!guessed) return links;
  addExtraData(dc, 'Tank gas mixes', 'guessed by Subsurface');
  return guessed;
}

function warnOfGas(data: DeviceData, oxygen: number, helium: number): void {
  if (data.warnedOfGas) return;
  data.warnedOfGas = true;
  reportError(
    'unlikely dive gas data from libdivecomputer: ' +
      `o2 = ${formatFixed(oxygen, 3)} he = ${formatFixed(helium, 3)}`,
  );
}

function readGas(data: DeviceData, cylinder: Cylinder, gas: DcGas, divemode: DiveMode): void {
  if (!gas) return;
  const oxygen = gas[0] ?? 0;
  const helium = gas[1] ?? 0;
  let o2 = lrint(oxygen * 1000);
  let he = lrint(helium * 1000);
  if (o2 + he <= O2_IN_AIR || o2 > 1000) {
    warnOfGas(data, oxygen, helium);
    o2 = 0;
  }
  if (he < 0 || o2 + he > 1000) {
    warnOfGas(data, oxygen, helium);
    he = 0;
  }
  cylinder.gasmix = { o2, he };
  switch (gas[2] as DcGasUsage) {
    case DcGasUsage.DILUENT:
      cylinder.cylinderUse = CylinderUse.DILUENT;
      break;
    case DcGasUsage.OXYGEN:
      cylinder.cylinderUse = CylinderUse.OXYGEN;
      break;
    case DcGasUsage.OPEN_CIRCUIT:
      cylinder.cylinderUse = CylinderUse.OC_GAS;
      break;
    default:
      cylinder.cylinderUse = divemode === DiveMode.CCR ? CylinderUse.DILUENT : CylinderUse.OC_GAS;
  }
}

/**
 * The kinds of tank by the working pressures the EON Steel knows, corrected. The second is
 * wrong, as an HP tank has 3440 psi, but the computer only takes 3400.
 */
const EON_STEEL_TANKS: Record<number, string> = {
  206843: 'AL',
  234422: 'HP',
  179263: 'LP+',
  165474: 'LP',
};

/**
 * The EON Steel gets imperial tanks wrong: the pressures are off by a constant factor, and the
 * sizes are not the multiples of 10 cuft that one can enter.
 */
function fixEonSteelTank(cylinder: Cylinder): void {
  const pressure = lrint((cylinder.workingpressure * 206.843) / 206.7);
  cylinder.workingpressure = pressure;
  const cuft = toInt((lrint(mlToCuft(gasVolume(cylinder, pressure))) + 5) / 10) * 10;
  const name = EON_STEEL_TANKS[pressure];
  cylinder.description = name ? `${name}${cuft}` : `${cuft} cuft`;
  cylinder.size = lrint((cuftToL(cuft) * 1000) / mbarToAtm(pressure));
}

/** Whether the computer knows the size. */
function readTank(
  data: DeviceData,
  cylinder: Cylinder,
  tank: DcTank,
  divemode: DiveMode,
  ngases: number,
  ntanks: number,
): boolean {
  if (!tank) return false;
  const type = tank[1];
  const volume = tank[2] ?? 0;
  const begin = tank[4] ?? 0;
  const end = tank[5] ?? 0;
  cylinder.size = lrint(volume * 1000);
  cylinder.workingpressure = lrint((tank[3] ?? 0) * 1000);
  if (type & DC_TANKINFO_IMPERIAL && data.model === 'Suunto EON Steel') fixEonSteelTank(cylinder);
  cylinder.cylinderUse = cylinderUseFromTankUsage(
    cylinder.cylinderUse,
    tank[6],
    divemode,
    ngases,
    ntanks,
  );
  if (!nearly0(begin)) {
    if (!nearly0(end)) {
      cylinder.start = lrint(begin * 1000);
      cylinder.end = lrint(end * 1000);
    } else if (data.vendor === 'Uwatec') {
      // Some have no pressures but a start that matches the use and an end of 0, which would
      // not be valid. An arbitrary 30 bar on top of both makes them so.
      cylinder.start = lrint(begin * 1000 + 30000);
      cylinder.end = 30000;
    }
  }
  return !nearly0(volume);
}

/** parse_gasmixes(): the cylinders. Returns the cylinder of each gas mix. */
function readCylinders(data: DeviceData, dive: Dive, from: DcDive): number[] {
  const gases = from.gases ?? [];
  const tanks = from.tanks ?? [];
  const ngases = gases.length;
  const ntanks = tanks.length;
  const { divemode } = dive.dcs[0];

  const links = linksOfTanks(dive, from, tanks, ngases);
  const linked = tanksLinkedToGasmixes(links, ngases);
  // With links the numbers need not match.
  if (!linked && ntanks && ntanks < ngases) {
    data.warnedOfGas = true;
    reportError(`Warning: different number of gases (${ngases}) and cylinders (${ntanks})`);
  } else if (!linked && ntanks > ngases) {
    data.warnedOfGas = true;
    reportError(`Warning: smaller number of gases (${ngases}) than cylinders (${ntanks}).`);
  }

  const sources = matchTanksToGasmixes(links, ngases);
  let bottomGas: GasMix = ngases === 0 ? GASMIX_AIR : { o2: 1000, he: 0 };
  let knowsVolume = false;
  dive.cylinders = sources.map(({ gasmix, tank }) => {
    const cylinder = new Cylinder();
    cylinder.cylinderUse = CylinderUse.NOT_USED;
    if (gasmix >= 0 && gases[gasmix]) {
      readGas(data, cylinder, gases[gasmix], divemode);
      bottomGas = getDeeperGasmix(bottomGas, cylinder.gasmix);
    }
    if (tank >= 0 && readTank(data, cylinder, tanks[tank], divemode, ngases, ntanks)) {
      knowsVolume = true;
    }
    if (!knowsVolume) fillDefaultCylinder(dive, cylinder);
    // There is no switch depth, so that is by the deco pO2. After the default cylinder, which
    // may have set a bottom MOD.
    cylinder.depth = calculateDecoSwitchDepth(dive, cylinder.gasmix);
    if (cylinder.description === '') cylinder.description = 'unknown';
    return cylinder;
  });

  // A tank without a gas mix gets the bottom gas, now that all are known. Among links it is one
  // whose gas mix is not known, rather than one too many, so it counts as used.
  sources.forEach(({ gasmix, tank }, i) => {
    if (gasmix >= 0) return;
    const cylinder = dive.cylinders[i];
    cylinder.gasmix = bottomGas;
    cylinder.depth = calculateDecoSwitchDepth(dive, bottomGas);
    const excluded = tanks[tank]?.[6] === DcTankUsage.EXCLUDED;
    if (
      linked &&
      cylinder.cylinderUse === CylinderUse.NOT_USED &&
      !excluded &&
      divemode === DiveMode.OC
    ) {
      cylinder.cylinderUse = CylinderUse.OC_GAS;
    }
  });
  return gasmixCylinders(
    sources,
    ngases,
    dive.cylinders.map((cylinder) => cylinder.cylinderUse !== CylinderUse.NOT_USED),
  );
}

/**
 * libdc_fixup_cylinder_pressures(): the pressures of the cylinders that have pressure samples.
 *
 * libdivecomputer gives the first and the last of them. The core takes the first and the last
 * under water, which leaves out what was breathed at the surface, so what came from the backend
 * is cleared (`clearBackendPressures`).
 *
 * A stage whose valve stays closed until the gas switch first reads what is left in its
 * regulator. So if the second highest pressure under water is more than 10 bar above the first,
 * that is the start. The second highest, so that a single bad reading does not count.
 */
export function libdcFixupCylinderPressures(dive: Dive, clearBackendPressures: boolean): void {
  const CLOSED_VALVE_MARGIN = 10000;
  const { samples } = dive.dcs[0];
  const slots = usedPressureSlots(samples);

  dive.cylinders.forEach((cylinder, index) => {
    let hasPressureSamples = false;
    let first = 0;
    let highest = 0;
    let secondHighest = 0;
    for (let i = 0; i < samples.length; i += 1) {
      for (const slot of slots) {
        const pressure = samples.pressure[slot].get(i);
        if (pressure <= 0 || samples.sensor[slot].get(i) !== index) continue;
        hasPressureSamples = true;
        if (samples.depth.get(i) < SURFACE_THRESHOLD) continue;
        if (!first) first = pressure;
        if (pressure > highest) {
          secondHighest = highest;
          highest = pressure;
        } else if (pressure > secondHighest) {
          secondHighest = pressure;
        }
      }
    }
    if (!hasPressureSamples) return;
    if (first && secondHighest > first + CLOSED_VALVE_MARGIN) {
      if (clearBackendPressures || cylinder.start < secondHighest) cylinder.start = secondHighest;
    } else if (clearBackendPressures) {
      cylinder.start = 0;
    }
    if (clearBackendPressures) cylinder.end = 0;
  });
}

// --- Samples -----------------------------------------------------------------------------

/** The names of libdivecomputer's events, by SampleEvent. The file format has them. */
const EVENT_NAMES = [
  'none',
  'deco stop',
  'rbt',
  'ascent',
  'ceiling',
  'workload',
  'transmitter',
  'violation',
  'bookmark',
  'surface',
  'safety stop',
  'gaschange',
  'safety stop (voluntary)',
  'safety stop (mandatory)',
  'deepstop',
  'ceiling (safety stop)',
  'below floor',
  'divetime',
  'maxdepth',
  'OLF',
  'pO₂',
  'airtime',
  'rgbm',
  'heading',
  'tissue level warning',
  'gaschange',
];

/** Where the first and the last GPS fix among the samples were. */
export type SampleLocations = { first: Location | null; last: Location | null };

/**
 * sample_cb(), for all samples: adds them and their events to `dc`. `gasCylinder` is the
 * cylinder of each gas mix.
 */
export function readSamples(
  dc: DiveComputer,
  values: readonly DcNumber[],
  eventNames: readonly string[],
  gasCylinder: readonly number[],
): SampleLocations {
  const { samples } = dc;
  const locations: SampleLocations = { first: null, last: null };
  // What a sample does not say anew holds on from the one before.
  let stoptime = 0;
  let stopdepth = 0;
  let ndl = -1;
  let po2 = 0;
  let cns = 0;
  let heartbeat = 0;
  let bearing = -1;
  let inDeco = 0;
  // Whether the current sample reported a TTS or RBT itself.
  let gotTts = false;
  let gotRbt = false;
  let at = samples.length - 1;

  const cylinderOf = (gasmix: number): number => {
    const cylinder = gasCylinder[gasmix] ?? -1;
    return cylinder >= 0 ? cylinder : gasmix;
  };

  const startSample = (seconds: number): void => {
    at = prepareSample(dc);
    samples.time.set(at, seconds);
    samples.depth.set(at, -1);
    samples.inDeco.set(at, inDeco);
    samples.ndl.set(at, ndl);
    samples.stoptime.set(at, stoptime);
    samples.stopdepth.set(at, stopdepth);
    samples.setpoint.set(at, po2);
    samples.cns.set(at, cns);
    samples.heartbeat.set(at, heartbeat);
    samples.bearing.set(at, bearing);
    // A record without a depth, e.g. for an event between two regular samples, usually has no
    // TTS or RBT, so it keeps those of the one before instead of showing a false zero. What it
    // reports itself, also a zero, replaces them. A depth makes it a regular sample, which
    // has only its own (see DEPTH).
    if (at > 0) {
      samples.tts.set(at, samples.tts.get(at - 1));
      samples.rbt.set(at, samples.rbt.get(at - 1));
    }
    gotTts = false;
    gotRbt = false;
  };

  const readEvent = (i: number): void => {
    const type = values[i + 1] ?? 0;
    const name =
      type === SampleEvent.STRING
        ? (eventNames[values[i + 5] ?? -1] ?? '')
        : (EVENT_NAMES[type] ?? 'invalid event number');
    const time = samples.time.get(at) + ((values[i + 2] ?? 0) | 0);
    const ev = addEvent(dc, time, type, (values[i + 3] ?? 0) | 0, (values[i + 4] ?? 0) | 0, name);
    if (isGaschange(ev) && ev.gasIndex >= 0) ev.gasIndex = cylinderOf(ev.gasIndex);
  };

  const readDeco = (i: number): void => {
    const type = values[i + 1] as DcDeco;
    const time = (values[i + 2] ?? 0) | 0;
    const depth = lrint((values[i + 3] ?? 0) * 1000.0);
    const tts = (values[i + 4] ?? 0) | 0;
    if (type === DcDeco.NDL) {
      ndl = time;
      stopdepth = depth;
      inDeco = 0;
      // There is no stop, so that of the last one does not hold on.
      stoptime = 0;
      samples.ndl.set(at, ndl);
    } else if (type === DcDeco.DECOSTOP || type === DcDeco.DEEPSTOP) {
      stopdepth = depth;
      stoptime = time;
      inDeco = stopdepth > 0 ? 1 : 0;
      // From the next sample on.
      ndl = 0;
    } else if (type === DcDeco.SAFETYSTOP) {
      stopdepth = depth;
      stoptime = time;
      inDeco = 0;
    }
    samples.stopdepth.set(at, stopdepth);
    samples.stoptime.set(at, stoptime);
    samples.inDeco.set(at, inDeco);
    if (tts) {
      samples.tts.set(at, tts);
      gotTts = true;
    }
  };

  const readPpo2 = (sensor: number, bar: number): void => {
    const mbar = lrint(bar * 1000) & 0xffff;
    if (sensor < 0) {
      samples.o2sensor[DC_REPORTED_PPO2].set(at, mbar);
    } else if (sensor >= MAX_O2_SENSORS) {
      reportError(`${sensor + 1} is more o2 sensors than we can handle`);
    } else {
      samples.o2sensor[sensor].set(at, mbar);
      dc.noO2sensors = Math.max(dc.noO2sensors, sensor + 1);
    }
  };

  for (let i = 0; i < values.length; i += 1 + SAMPLE_SIZE[values[i] as DcSample]) {
    const type = values[i] as DcSample;
    const value = values[i + 1] ?? 0;
    if (type === DcSample.TIME) {
      startSample(toInt(value / 1000));
      continue;
    }
    if (at < 0) at = prepareSample(dc);
    switch (type) {
      case DcSample.DEPTH:
        samples.depth.set(at, lrint(value * 1000));
        if (!gotTts) samples.tts.set(at, 0);
        if (!gotRbt) samples.rbt.set(at, 0);
        break;
      case DcSample.PRESSURE:
        samples.addPressure(at, value | 0, lrint((values[i + 2] ?? 0) * 1000));
        break;
      case DcSample.GASMIX:
        if (value >= 0) {
          const cylinder = cylinderOf(value);
          const { GASCHANGE2 } = SampleEvent;
          addEvent(dc, samples.time.get(at), GASCHANGE2, cylinder + 1, 0, 'gaschange');
        }
        break;
      case DcSample.TEMPERATURE:
        samples.temperature.set(at, cToMkelvin(value));
        break;
      case DcSample.EVENT:
        readEvent(i);
        break;
      case DcSample.RBT:
        samples.rbt.set(at, (value * 60) | 0);
        gotRbt = true;
        break;
      case DcSample.TTS:
        samples.tts.set(at, value | 0);
        gotTts = true;
        break;
      case DcSample.LOCATION:
        locations.last = createLocation(value, values[i + 2] ?? 0);
        locations.first ??= locations.last;
        break;
      // The core has 8 bits for a heart rate, and 16 for the three below.
      case DcSample.HEARTBEAT:
        heartbeat = value & 0xff;
        samples.heartbeat.set(at, heartbeat);
        break;
      case DcSample.BEARING:
        bearing = (value << 16) >> 16;
        samples.bearing.set(at, bearing);
        break;
      case DcSample.SETPOINT:
        po2 = lrint(value * 1000) & 0xffff;
        samples.setpoint.set(at, po2);
        break;
      case DcSample.CNS:
        cns = lrint(value * 100) & 0xffff;
        samples.cns.set(at, cns);
        break;
      case DcSample.PPO2:
        readPpo2(value, values[i + 2] ?? 0);
        break;
      case DcSample.DECO:
        readDeco(i);
        break;
    }
  }
  return locations;
}

// --- A dive ------------------------------------------------------------------------------

const coordinates = ({ lat, lon }: Location): string =>
  `${formatFixed(lat / 1000000.0, 6)}, ${formatFixed(lon / 1000000.0, 6)}`;

function moveToNewSite(log: DiveLog, dive: Dive, name: string, location: Location): void {
  unregisterDiveFromDiveSite(dive);
  addDiveToSite(createSite(log.sites, name, location), dive);
}

function readString(
  data: DeviceData,
  dive: Dive,
  [key, value]: [string, string],
  hasLocation: boolean,
): void {
  const dc = dive.dcs[0];
  if (key === 'Dive ID') {
    if (!dc.diveid) dc.diveid = calculateStringHash(value);
    return;
  }
  // This picks up the serial number and the firmware.
  addExtraData(dc, key, value);

  // "GPS1" goes above the others, of which the first that comes counts.
  if (hasLocation || !key.startsWith('GPS') || (dive.diveSite && key !== 'GPS1')) return;
  const location = parseLocation(value);
  if (location.lat && location.lon) moveToNewSite(data.log, dive, value, location);
}

/** In the order in which the fields are read, of which the first that failed is the reason. */
const HEADER_ERRORS: readonly [field: string, message: string][] = [
  ['datetime', 'Error parsing the datetime'],
  ['divetime', 'Error parsing the divetime'],
  ['maxdepth', 'Error parsing the maxdepth'],
  ['temperatureSurface', 'Error parsing temperature'],
  ['temperatureMaximum', 'Error parsing temperature'],
  ['temperatureMinimum', 'Error parsing temperature'],
  ['gases', 'Error parsing the gas mix count'],
  ['salinity', 'Error obtaining water salinity'],
  ['atmospheric', 'Error obtaining surface pressure'],
  ['location', 'Error obtaining location'],
  ['divemode', 'Error obtaining dive mode'],
];

/** libdc_header_parser(): all but the samples. Returns the cylinder of each gas mix. */
function readHeader(
  data: DeviceData,
  dive: Dive,
  from: DcDive,
  location: Location | null,
): number[] {
  const dc = dive.dcs[0];
  if (from.datetime) {
    const timezone = from.datetime[6];
    if (timezone !== null) {
      const sign = timezone < 0 ? '' : '+';
      addExtraData(dc, STRING_KEY_TIMEZONE_OFFSET, `${sign}${timezone}`);
    }
  }
  if (from.divetime !== undefined) dc.duration = from.divetime | 0;
  if (from.maxdepth !== undefined) dc.maxdepth = lrint((from.maxdepth ?? 0) * 1000);
  if (from.temperatureSurface !== undefined) dc.airtemp = cToMkelvin(from.temperatureSurface ?? 0);
  // There is one water temperature, which is the lowest if that is known.
  const water =
    from.temperatureMinimum !== undefined ? from.temperatureMinimum : from.temperatureMaximum;
  if (water !== undefined) dc.watertemp = cToMkelvin(water ?? 0);
  if (from.salinity) {
    const [type, density] = from.salinity;
    // Some have the density, and some the type of water only.
    dc.salinity =
      lrint((density ?? 0) * 10.0) ||
      (type === DC_WATER_FRESH ? FRESHWATER_SALINITY : SEAWATER_SALINITY);
  }
  if (from.atmospheric !== undefined) {
    dc.surfacePressure = lrint((from.atmospheric ?? 0) * 1000.0);
  }
  if (location) moveToNewSite(data.log, dive, coordinates(location), location);
  for (const text of from.strings ?? []) readString(data, dive, text, location !== null);
  if (from.divemode !== undefined) dc.divemode = DIVEMODES[from.divemode] ?? dc.divemode;
  return readCylinders(data, dive, from);
}

function whenOf({ datetime }: DcDive): number {
  if (!datetime) return 0;
  const [year, month, mday, hour, min, sec] = datetime;
  return utcMktime({ year, mon: month - 1, mday, hour, min, sec, wday: 0 });
}

function mightBeSameDc(a: DiveComputer, b: DiveComputer): boolean {
  if (a.model === '' || b.model === '') return true;
  if (!sameIgnoringCase(a.model, b.model)) return false;
  return !a.deviceid || !b.deviceid || a.deviceid === b.deviceid;
}

/** Whether the logbook has the dive, by its id or else by its time. */
const isKnownDive = (dc: DiveComputer): boolean =>
  state.log.dives.some(
    ({ dcs }) =>
      dcs.some((b) => matchOneDc(dc, b) > 0) ||
      dcs.some((b) => dc.when === b.when && mightBeSameDc(dc, b)),
  );

/**
 * dive_cb(): adds a dive to the log of the download. Returns whether to go on to the next one,
 * which is older: false at a dive the logbook has. A dive that cannot be parsed is left out.
 */
export function addDownloadedDive(data: DeviceData, from: DcDive, say: Say): boolean {
  data.diveNumber += 1;
  const fail = (message: string): true => {
    reportError(`Dive ${data.diveNumber}: ${message}`);
    return true;
  };
  if (from.parserError !== undefined) {
    const model = `${data.vendor} ${data.product}`;
    return fail(`Unable to create parser for ${model}: ${from.parserError}`);
  }

  const { failed = {} } = from;
  const dive = new Dive();
  const dc = dive.dcs[0];
  dive.when = dc.when = whenOf(from);
  if (failed.datetime === undefined) {
    say(`Dive ${data.diveNumber}: ${getDiveDateString(dive.when)}`);
  }
  const header = HEADER_ERRORS.find(([field]) => failed[field] !== undefined);
  if (header) {
    fail(header[1]);
    return fail(`Error parsing the header: ${failed[header[0]]}`);
  }
  if (failed.samples !== undefined) return fail(`Error parsing the samples: ${failed.samples}`);

  const fingerprint = bytesFromHex(from.fingerprint);
  dc.model = data.model;
  dc.diveid = calculateDiveid(fingerprint);
  const location = from.location
    ? createLocation(from.location[0] ?? 0, from.location[1] ?? 0)
    : null;
  const gasCylinder = readHeader(data, dive, from, location);
  const fixes = readSamples(dc, from.samples ?? [], from.eventNames ?? [], gasCylinder);
  // A fix among the samples is where the dive began, which the header's need not be.
  if (fixes.first) moveToNewSite(data.log, dive, coordinates(fixes.first), fixes.first);
  const start = fixes.first ?? location;
  if (start) addExtraData(dc, 'Start location', coordinates(start));
  if (fixes.last) addExtraData(dc, 'End location', coordinates(fixes.last));

  // Virtually every computer has these two in its devinfo event, if not as strings.
  if (dc.serial === '' && data.serial) {
    dc.serial = String(data.serial);
    dc.deviceid = calculateStringHash(dc.serial);
  }
  if (dc.fwVersion === '' && data.firmware) dc.fwVersion = String(data.firmware);

  // Now that the device id is the final one.
  if (fingerprint.length > 0 && !data.fingerprint) {
    data.fingerprint = { raw: fingerprint, deviceId: dc.deviceid, diveId: dc.diveid };
  }

  if (!data.force && isKnownDive(dc)) {
    say(`Already downloaded dive at ${getDiveDateString(dive.when)}`);
    unregisterDiveFromDiveSite(dive);
    return false;
  }

  // The first sample of this one is often 0 °C, and only the next has the temperature.
  const { temperature } = dc.samples;
  if (
    dc.model === 'Tecdiving DiveComputer.eu' &&
    temperature.get(0) === ZERO_C_IN_MKELVIN &&
    temperature.get(1) > ZERO_C_IN_MKELVIN
  ) {
    temperature.set(0, temperature.get(1));
  }
  libdcFixupCylinderPressures(dive, true);
  dc.samples.trim();
  recordDive(data.log.dives, dive);
  return true;
}

// --- Fingerprints ------------------------------------------------------------------------

// The fingerprint is what the computer calls its newest dive, and it only hands out what is
// newer. It is kept in the logbook file (state.fingerprints) and in a file of its own, which
// knows of downloads the logbook was not saved after. Both are found by the model and the
// serial number of the devinfo event, as that is all that is known when it is needed, and both
// name the dive, as it is only good for as long as that dive is in the logbook.

const fingerprintFile = (data: DeviceData): string => {
  const model = calculateStringHash(data.model).toString(16).padStart(4, '0');
  return `${data.directory}/fingerprints/${model}.${data.serial}`;
};

/** lookup_fingerprint(): where the download may stop. Null to get everything. */
export function lookupFingerprint(data: DeviceData): Uint8Array | null {
  if (data.force) return null;
  const model = calculateStringHash(data.model);
  const stored = getFingerprintData(state.fingerprints, model, data.serial, state.log.dives);
  if (stored && stored.length > 0) return stored;
  if (data.directory === '') return null;

  const path = fingerprintFile(data);
  if (!coreFiles().exists(path)) return null;
  // The fingerprint, and then the ids of the device and of the dive.
  const bytes = coreFiles().read(path);
  const size = bytes.length - 8;
  if (size <= 0) return null;
  const ids = new DataView(bytes.buffer, bytes.byteOffset + size, 8);
  const known = hasDive(state.log.dives, ids.getUint32(0, true), ids.getUint32(4, true));
  return known ? bytes.slice(0, size) : null;
}

/**
 * At the end of a download, however it ended: there is a fingerprint only if a dive came
 * through, and it is not used before that dive is in the logbook.
 */
export function saveFingerprint(data: DeviceData): void {
  if (!data.fingerprint?.diveId) return;
  const { raw, deviceId, diveId } = data.fingerprint;
  const model = calculateStringHash(data.model);
  createFingerprintNode(state.fingerprints, model, data.serial, raw, deviceId, diveId);
  if (data.directory === '') return;

  const bytes = new Uint8Array(raw.length + 8);
  bytes.set(raw);
  const ids = new DataView(bytes.buffer, raw.length, 8);
  ids.setUint32(0, deviceId, true);
  ids.setUint32(4, diveId, true);
  const path = fingerprintFile(data);
  try {
    coreFiles().createFolder(`${data.directory}/fingerprints`);
    coreFiles().write(`${path}.tmp`, bytes);
    coreFiles().rename(`${path}.tmp`, path);
  } catch {
    // Only a shortcut for the next download, and the logbook has it too.
  }
}

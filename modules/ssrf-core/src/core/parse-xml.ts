// AI-generated (Claude)
// Port of core/parse-xml.cpp: from an XML file to a log.
//
// The C++ makes a name of every attribute and text of the document, which is its own and that
// of what holds it, "depth.sample" for instance, and runs down a list of patterns for the place
// in the log it is at. Here the lists are tables that remember what each name came to. So a
// Subsurface logbook goes straight from the reader into the model, without a document in
// between. Files of other programs are first turned into such a logbook by a stylesheet.
//
// The C++ also has names for Diving Log and UDDF without their stylesheets. Both always go
// through one, so they are left out, and with them all units but metres, bar, degrees C and kg.

import { addGasSwitchEvent, getOrCreateCylinder } from './dive';
import { addDiveToSite, hasGpsLocation } from './divesite';
import { createSite, getByGpsProximity, getByUuid } from './divesitetable';
import { cylinderuseFromText } from './equipment';
import { reportError } from './errors';
import { DIVEMODE_TEXT } from './event';
import { printGpsCoords } from './format';
import type { GasMix } from './gas';
import {
  CylinderUse,
  state as core,
  WeightSystem,
  type Cylinder,
  type DiveComputer,
  type DiveLog,
  type TagList,
  type TaxonomyCategory,
  type TaxonomyOrigin,
} from './model';
import { lrint } from './numeric';
import {
  addDiveSite,
  cylinderStart,
  dcSettingsEnd,
  dcSettingsStart,
  divecomputerEnd,
  divecomputerStart,
  diveEnd,
  diveSiteEnd,
  diveSiteStart,
  diveStart,
  eventEnd,
  eventStart,
  extraDataEnd,
  extraDataStart,
  filterConstraintEnd,
  filterConstraintStart,
  filterPresetEnd,
  filterPresetStart,
  fingerprintSettingsEnd,
  fingerprintSettingsStart,
  fulltextEnd,
  fulltextStart,
  getDc,
  ParserState,
  pictureEnd,
  sampleEnd,
  SampleField,
  sampleStart,
  settingsEnd,
  settingsStart,
  tankSensorMappingEnd,
  tankSensorMappingStart,
  trimspace,
  tripEnd,
  tripStart,
  useridStart,
  useridStop,
  wsStart,
} from './parse';
import { DC_REPORTED_PPO2, MAX_O2_SENSORS } from './samples';
import type { Steps } from './steps';
import {
  asciiStrtod,
  atoi,
  isSpace,
  parseHex,
  permissiveStrtod,
  scanInts,
  scanned,
  strtodEnd,
} from './strtod';
import { taglistAddTag } from './tag';
import { taxonomySetCategory } from './taxonomy';
import { utcMktime } from './time';
import { cToMkelvin, hasLocation, sameLocation, ZERO_C_IN_MKELVIN, type Location } from './units';
import {
  attributeOf,
  parseDocument,
  rootElement,
  stripNamespaces,
  walkDocument,
  type XmlDocument,
} from './xml/dom';
import { isBlank, parseXml, readRoot, type XmlHandler } from './xml/reader';
import { transformSteps, XsltError } from './xml/xslt';
import type { XmlParams } from './xmlparams';

// --- Values ------------------------------------------------------------------------------
//
// What takes `old` returns it for a text that makes no sense, so that the value stays.

function isDigit(code: number): boolean {
  return code >= 48 && code <= 57;
}

/** With a decimal point or, if what is before it is a whole number, a comma. See strtodEnd. */
function parseFloatValue(text: string): number {
  const value = asciiStrtod(text);
  return text.charCodeAt(strtodEnd) === 44 && strtodEnd > 0 && Number.isInteger(value)
    ? permissiveStrtod(text)
    : value;
}

/** As an int. What is too big for one makes no sense either, and overflows in C++. */
const rounded = (value: number, old: number): number =>
  strtodEnd > 0 && Math.abs(value) <= 2147483647 ? lrint(value) : old;

/** In thousandths: m to mm, l to ml, kg to g. */
const parseMilli = (text: string, old: number): number =>
  rounded(parseFloatValue(text) * 1000.0, old);

/** mbar */
function parsePressure(text: string, old: number): number {
  const value = parseFloatValue(text);
  if (strtodEnd === 0) return old;
  // It should be bar, but some have mbar.
  const mbar = Math.abs(value) < 5000 ? value * 1000 : value;
  return Math.abs(mbar) > 5 && Math.abs(mbar) < 5000000 ? lrint(mbar) : old;
}

/** mbar, of oxygen. uint16 */
const parseO2Pressure = (text: string): number => rounded(asciiStrtod(text) * 1000.0, 0) & 0xffff;

/** mK. 0 for what is outside -40 to 70 degrees C. */
function parseTemperature(text: string, old: number): number {
  const value = parseFloatValue(text);
  const mkelvin = strtodEnd > 0 ? cToMkelvin(value) : old;
  return mkelvin < ZERO_C_IN_MKELVIN - 40000 || mkelvin > ZERO_C_IN_MKELVIN + 70000 ? 0 : mkelvin;
}

/** g per 10 l */
const parseSalinity = (text: string, old: number): number =>
  rounded(parseFloatValue(text) * 10.0, old);

/** s, from "h:m:s", "m:s" or "s". 0 for anything else. */
function parseSampletime(text: string): number {
  switch (scanInts(text, '::')) {
    case 1:
      return scanned[0];
    case 2:
      return (scanned[0] * 60 + scanned[1]) | 0;
    case 3:
      return ((scanned[0] * 60 + scanned[1]) * 60 + scanned[2]) | 0;
    default:
      return 0;
  }
}

/** DivingLog 5.08 sometimes has 44.00 in place of 44:00. */
const parseDuration = (text: string): number =>
  parseSampletime(text.includes(':') ? text : text.replace('.', ':'));

const parseOffset = (text: string): number =>
  text.startsWith('-') ? -parseSampletime(text.slice(1)) + 0 : parseSampletime(text);

/** Permille, from percent or, without the sign, a fraction. */
function parsePercent(text: string, old: number): number {
  let value = parseFloatValue(text);
  if (strtodEnd === 0) return old;
  if (value <= 1.0) {
    let at = strtodEnd;
    while (isSpace(text.charCodeAt(at))) at += 1;
    if (text[at] !== '%') value *= 100;
  }
  return value >= 0 && value <= 100.0 ? lrint(value * 10) : old;
}

/** libdivecomputer has negative percentages. */
const parseGasPercent = (text: string, old: number): number =>
  text.startsWith('-') ? old : parsePercent(text, old);

/** What libdivecomputer calls the modes of DIVEMODE_TEXT. */
const LIBDC_DIVEMODE_TEXT = ['oc', 'cc', 'pscr', 'freedive'];

function parseDivemode(text: string, old: number): number {
  const name = trimspace(text);
  const mode = DIVEMODE_TEXT.indexOf(name);
  if (mode >= 0) return mode;
  const libdc = LIBDC_DIVEMODE_TEXT.indexOf(name);
  return libdc >= 0 ? libdc : old;
}

/** 0 to 5 */
function parseRating(text: string, old: number): number {
  const value = atoi(text);
  return value >= 0 && value <= 5 ? value : old;
}

const toInt16 = (value: number): number => (value << 16) >> 16;

/** Where the last parseDegrees() ended. */
let degreesEnd = 0;

/** Microdegrees from degrees, by digits and so without the rounding of a float. */
function parseDegrees(text: string, from: number): number {
  let at = from;
  while (isSpace(text.charCodeAt(at))) at += 1;
  const sign = text.charCodeAt(at);
  if (sign === 45 || sign === 43) at += 1;
  let value = 0;
  for (; isDigit(text.charCodeAt(at)); at += 1) value = value * 10 + text.charCodeAt(at) - 48;
  if (text.charCodeAt(at) === 46) at += 1;
  for (let decimals = 0; decimals < 6; decimals += 1) {
    value *= 10;
    if (isDigit(text.charCodeAt(at))) {
      value += text.charCodeAt(at) - 48;
      at += 1;
    }
  }
  if (text.charCodeAt(at) >= 53 && text.charCodeAt(at) <= 57) value += 1;
  while (isDigit(text.charCodeAt(at))) at += 1;
  degreesEnd = at;
  return ((sign === 45 ? -value : value) | 0) + 0;
}

/** Latitude and longitude in degrees, with a blank or a comma between. */
export function parseLocation(text: string): Location {
  const lat = parseDegrees(text, 0);
  const lon = parseDegrees(text, text.charCodeAt(degreesEnd) === 44 ? degreesEnd + 1 : degreesEnd);
  return { lat, lon };
}

// --- Dates ------------------------------------------------------------------------------
//
// Date and time can come apart, in that order. `curTm` has what is known so far.

function setTm(state: ParserState, year: number, month: number, day: number, from: number): void {
  const tm = state.curTm;
  tm.year = year;
  tm.mon = month - 1;
  tm.mday = day;
  tm.hour = scanned[from];
  tm.min = scanned[from + 1];
  tm.sec = scanned[from + 2];
}

/** "d.m.y" or "y-m-d", and maybe the time. */
function parseDivedate(state: ParserState, text: string, old: number): number {
  for (const separators of ['.. ::', '-- ::']) {
    const count = scanInts(text, separators);
    if (count < 3) continue;
    for (let i = count; i < 6; i += 1) scanned[i] = 0;
    const [first, month, last] = scanned;
    if (separators[0] === '.') setTm(state, last, month, first, 3);
    else setTm(state, first, month, last, 3);
    return utcMktime(state.curTm);
  }
  return old;
}

/** "h:m:s" or "h:m" */
function parseDivetime(state: ParserState, text: string, old: number): number {
  const count = scanInts(text, '::');
  if (count < 2) return old;
  const tm = state.curTm;
  tm.hour = scanned[0];
  tm.min = scanned[1];
  tm.sec = count > 2 ? scanned[2] : 0;
  return utcMktime(tm);
}

/** "2011-03-20 10:22:38", all of it */
function parseDivedatetime(state: ParserState, text: string, old: number): number {
  if (scanInts(text, '-- ::') !== 6) return old;
  setTm(state, scanned[0], scanned[1], scanned[2], 3);
  return utcMktime(state.curTm);
}

// --- Tags ---------------------------------------------------------------------------------

/** Separated by commas. An empty one does not count, nor does one that ends in a backslash. */
function parseTags(text: string, tags: TagList): void {
  let start = 0;
  let inTag = true;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (char === ',') {
      if (inTag && i > 0 && text[i - 1] !== '\\') taglistAddTag(tags, text.slice(start, i));
      inTag = false;
    } else if (char !== ' ' && !inTag) {
      inTag = true;
      start = i;
    }
  }
  if (inTag && text) taglistAddTag(tags, text.slice(start));
}

// --- Dive sites of files that have them in the dive ------------------------------------------

/** From a file with latitude and longitude apart. */
function setDegree(state: ParserState, degree: Partial<Location>): void {
  const dive = state.curDive!;
  if (dive.diveSite) {
    dive.diveSite.location = { ...dive.diveSite.location, ...degree };
  } else {
    addDiveToSite(createSite(state.log.sites, '', { lat: 0, lon: 0, ...degree }), dive);
  }
}

function setGpsInDive(state: ParserState, text: string): void {
  const dive = state.curDive!;
  const location = parseLocation(text);
  const site = dive.diveSite;
  if (!site) {
    const nearby = getByGpsProximity(state.log.sites, location, 20);
    // The site may turn out to have another name than the dive's. Then a new one is made, of
    // these coordinates.
    if (nearby) state.curLocation = location;
    addDiveToSite(nearby ?? createSite(state.log.sites, '', location), dive);
  } else if (
    hasGpsLocation(site) &&
    hasLocation(location) &&
    !sameLocation(site.location, location)
  ) {
    const coords = printGpsCoords(location);
    site.notes += `\nmultiple GPS locations for this dive site; also ${coords}\n`;
  } else {
    site.location = location;
  }
}

// --- What each name means -----------------------------------------------------------------

type Setter = (state: ParserState, text: string) => void;
type Pattern = readonly [pattern: string, set: Setter];

/** How long a name can get in the C++, which cuts it there. */
const MAX_NAME = 31;

/** xmlAttr and xmlNode have the name without the prefix. */
const localName = (name: string): string => name.slice(name.indexOf(':') + 1);

/** The patterns for one place in the log, of which the first to match counts. */
class NameTable {
  /** By the name of what holds it, then by its own. Null for what nothing is done with. */
  private readonly known = new Map<string, Map<string, Setter | null>>();

  constructor(private readonly patterns: readonly Pattern[]) {}

  /** What is known of the names in `holder`. */
  within(holder: string): Map<string, Setter | null> {
    let names = this.known.get(holder);
    if (names === undefined) this.known.set(holder, (names = new Map()));
    return names;
  }

  /** Adds `own` to what is known. A pattern is a name as a whole or up to a dot. */
  resolve(names: Map<string, Setter | null>, own: string, holder: string): Setter | null {
    const isNamespace = own === 'xmlns' || own.startsWith('xmlns:');
    const full = holder ? `${localName(own)}.${localName(holder)}` : localName(own);
    const name = full.slice(0, MAX_NAME).toLowerCase();
    const found = isNamespace
      ? undefined
      : this.patterns.find(([pattern]) => name === pattern || name.startsWith(`${pattern}.`));
    const set = found ? found[1] : null;
    names.set(own, set);
    return set;
  }
}

const SETTINGS = new NameTable([
  ['model.fingerprint', (s, text) => (s.curSettings.fingerprint.model = parseHex(text))],
  ['serial.fingerprint', (s, text) => (s.curSettings.fingerprint.serial = parseHex(text))],
  ['deviceid.fingerprint', (s, text) => (s.curSettings.fingerprint.fdeviceid = parseHex(text))],
  ['diveid.fingerprint', (s, text) => (s.curSettings.fingerprint.fdiveid = parseHex(text))],
  ['data.fingerprint', (s, text) => (s.curSettings.fingerprint.data = trimspace(text))],
  ['model.divecomputerid', (s, text) => (s.curSettings.dc.model = trimspace(text))],
  ['nickname.divecomputerid', (s, text) => (s.curSettings.dc.nickname = trimspace(text))],
  ['serial.divecomputerid', (s, text) => (s.curSettings.dc.serialNr = trimspace(text))],
  ['state.autogroup', (s, text) => (s.log.autogroup = atoi(text) !== 0)],
]);

const DIVE_SITE = new NameTable([
  ['uuid', (s, text) => (s.curDiveSite!.uuid = parseHex(text))],
  ['name', (s, text) => (s.curDiveSite!.name = trimspace(text))],
  ['description', (s, text) => (s.curDiveSite!.description = trimspace(text))],
  ['notes', (s, text) => (s.curDiveSite!.notes = trimspace(text))],
  ['gps', (s, text) => (s.curDiveSite!.location = parseLocation(text))],
  ['cat.geo', (s, text) => (s.taxonomyCategory = atoi(text))],
  ['origin.geo', (s, text) => (s.taxonomyOrigin = atoi(text))],
  [
    // The value has to be the last attribute, which a writer does not owe us.
    'value.geo',
    (s, text) => {
      if (s.taxonomyCategory < 0 || s.taxonomyOrigin < 0) {
        reportError('Warning: taxonomy value without origin or category');
      } else {
        taxonomySetCategory(
          s.curDiveSite!.taxonomy,
          s.taxonomyCategory as TaxonomyCategory,
          trimspace(text),
          s.taxonomyOrigin as TaxonomyOrigin,
        );
      }
      s.taxonomyCategory = -1;
      s.taxonomyOrigin = -1;
    },
  ],
]);

const FILTER_CONSTRAINT = new NameTable([
  ['type', (s, text) => (s.filterConstraint.type = trimspace(text))],
  ['string_mode', (s, text) => (s.filterConstraint.stringMode = trimspace(text))],
  ['range_mode', (s, text) => (s.filterConstraint.rangeMode = trimspace(text))],
  ['negate', (s, text) => (s.filterConstraint.negate = atoi(text) !== 0)],
  ['constraint', (s, text) => (s.filterConstraint.data = trimspace(text))],
]);

const FULLTEXT = new NameTable([
  ['mode', (s, text) => (s.fulltextStringMode = trimspace(text))],
  ['fulltext', (s, text) => (s.fulltext = trimspace(text))],
]);

const FILTER = new NameTable([['name', (s, text) => (s.curFilter!.name = trimspace(text))]]);

const EVENT = new NameTable([
  ['event', (s, text) => (s.curEvent.name = trimspace(text))],
  ['name', (s, text) => (s.curEvent.name = trimspace(text))],
  [
    'time',
    (s, text) => {
      const start = s.inSample ? s.sample.get(SampleField.TIME) : 0;
      s.curEvent.time = start + parseSampletime(text);
    },
  ],
  ['type', (s, text) => (s.curEvent.type = atoi(text))],
  ['flags', (s, text) => (s.curEvent.flags = atoi(text))],
  ['value', (s, text) => (s.curEvent.value = atoi(text))],
  [
    'divemode',
    (s, text) => {
      const mode = DIVEMODE_TEXT.indexOf(trimspace(text));
      if (mode >= 0) s.curEvent.value = mode;
    },
  ],
  ['cylinder', (s, text) => (s.curEvent.gasIndex = atoi(text) + 1)],
  ['o2', (s, text) => (s.curEvent.gasMix = withO2(s.curEvent.gasMix, parsePercent, text))],
  ['he', (s, text) => (s.curEvent.gasMix = withHe(s.curEvent.gasMix, parsePercent, text))],
]);

type Percent = (text: string, old: number) => number;
const withO2 = (mix: GasMix, parse: Percent, text: string): GasMix => ({
  o2: parse(text, mix.o2),
  he: mix.he,
});
const withHe = (mix: GasMix, parse: Percent, text: string): GasMix => ({
  o2: mix.o2,
  he: parse(text, mix.he),
});

const O2_SENSORS = Array.from({ length: MAX_O2_SENSORS }, (_, i): Pattern => [
  `sensor${i + 1}.sample`,
  (s, text) => s.sample.set(SampleField.O2SENSOR + i, parseO2Pressure(text)),
]);

/** A transmitter and its pressure, up to five of them. */
const SENSOR_PRESSURES = Array.from({ length: 5 }, (_, i): Pattern => [
  `pressure${i}.sample`,
  (s, text) => s.sample.addPressure(i, parsePressure(text, 0)),
]);

const pressureInSlot =
  (slot: number): Setter =>
  ({ sample }, text) => {
    const field = SampleField.PRESSURE + slot;
    sample.set(field, parsePressure(text, sample.get(field)));
  };
const sampleTime =
  (field: SampleField): Setter =>
  ({ sample }, text) =>
    sample.set(field, parseSampletime(text));
const sampleDepth =
  (field: SampleField): Setter =>
  ({ sample }, text) =>
    sample.set(field, parseMilli(text, sample.get(field)));
const sampleTemperature: Setter = ({ sample }, text) =>
  sample.set(SampleField.TEMPERATURE, parseTemperature(text, sample.get(SampleField.TEMPERATURE)));
const sampleSetpoint: Setter = ({ sample }, text) =>
  sample.set(SampleField.SETPOINT, parseO2Pressure(text));

/** Of the cylinder in use. Another one than before is a gas switch. */
const sampleCylinder: Setter = (s, text) => {
  const index = toInt16(atoi(text));
  s.sample.set(SampleField.SENSOR, index);
  if (s.lastcylinderindex === index) return;
  addGasSwitchEvent(s.curDive!, getDc(s), s.sample.get(SampleField.TIME), index);
  s.lastcylinderindex = index;
};

/** The stop time libdivecomputer gave before is the one without a stop, for "ndl". */
const sampleLibdcDeco: Setter = ({ sample }, text) => {
  if (text === 'deco') {
    sample.set(SampleField.IN_DECO, 1);
  } else if (text === 'ndl') {
    sample.set(SampleField.IN_DECO, 0);
    sample.set(SampleField.NDL, sample.get(SampleField.STOPTIME));
    sample.set(SampleField.STOPTIME, 0);
  }
};

const SAMPLE = new NameTable([
  ['pressure.sample', pressureInSlot(0)],
  ['cylpress.sample', pressureInSlot(0)],
  ['pdiluent.sample', pressureInSlot(0)],
  ['o2pressure.sample', pressureInSlot(1)],
  ...SENSOR_PRESSURES,
  ['cylinderindex.sample', sampleCylinder],
  ['sensor.sample', (s, text) => s.sample.set(SampleField.SENSOR, toInt16(atoi(text)))],
  ['depth.sample', sampleDepth(SampleField.DEPTH)],
  ['temp.sample', sampleTemperature],
  ['temperature.sample', sampleTemperature],
  ['sampletime.sample', sampleTime(SampleField.TIME)],
  ['time.sample', sampleTime(SampleField.TIME)],
  ['ndl.sample', sampleTime(SampleField.NDL)],
  ['tts.sample', sampleTime(SampleField.TTS)],
  ['in_deco.sample', (s, text) => s.sample.set(SampleField.IN_DECO, atoi(text) === 1 ? 1 : 0)],
  ['stoptime.sample', sampleTime(SampleField.STOPTIME)],
  ['stopdepth.sample', sampleDepth(SampleField.STOPDEPTH)],
  ['cns.sample', (s, text) => s.sample.set(SampleField.CNS, atoi(text) & 0xffff)],
  ['rbt.sample', sampleTime(SampleField.RBT)],
  ...O2_SENSORS,
  [
    'dc_supplied_ppo2.sample',
    (s, text) => s.sample.set(SampleField.O2SENSOR + DC_REPORTED_PPO2, parseO2Pressure(text)),
  ],
  ['po2.sample', sampleSetpoint],
  ['heartbeat', (s, text) => s.sample.set(SampleField.HEARTBEAT, atoi(text) & 0xff)],
  ['bearing', (s, text) => s.sample.set(SampleField.BEARING, toInt16(atoi(text)))],
  ['setpoint.sample', sampleSetpoint],
  [
    'ppo2.sample',
    (s, text) => {
      if (s.nextO2Sensor <= DC_REPORTED_PPO2) {
        s.sample.set(SampleField.O2SENSOR + s.nextO2Sensor, parseO2Pressure(text));
      }
      s.nextO2Sensor += 1;
    },
  ],
  ['deco.sample', sampleLibdcDeco],
  ['time.deco', sampleTime(SampleField.STOPTIME)],
  ['depth.deco', sampleDepth(SampleField.STOPDEPTH)],
]);

/**
 * What a dive computer has. In old files it is there for the dive, and is then that of the
 * first computer.
 */
function dcDataFields(of: (state: ParserState) => DiveComputer): Pattern[] {
  type Field = 'maxdepth' | 'meandepth' | 'airtemp' | 'watertemp' | 'surfacePressure' | 'salinity';
  type Time = 'duration' | 'lastManualTime' | 'surfacetime';
  const value =
    (field: Field, parse: (text: string, old: number) => number): Setter =>
    (s, text) => {
      const dc = of(s);
      dc[field] = parse(text, dc[field]);
    };
  const time =
    (field: Time): Setter =>
    (s, text) => {
      of(s)[field] = parseDuration(text);
    };
  return [
    ['maxdepth', value('maxdepth', parseMilli)],
    ['meandepth', value('meandepth', parseMilli)],
    ['max.depth', value('maxdepth', parseMilli)],
    ['mean.depth', value('meandepth', parseMilli)],
    ['duration', time('duration')],
    ['divetime', time('duration')],
    ['divetimesec', time('duration')],
    ['last-manual-time', time('lastManualTime')],
    ['surfacetime', time('surfacetime')],
    ['airtemp', value('airtemp', parseTemperature)],
    ['watertemp', value('watertemp', parseTemperature)],
    ['air.temperature', value('airtemp', parseTemperature)],
    ['water.temperature', value('watertemp', parseTemperature)],
    ['pressure.surface', value('surfacePressure', parsePressure)],
    ['salinity.water', value('salinity', parseSalinity)],
    ['key.extradata', (s, text) => (s.curExtraData.key = trimspace(text))],
    ['value.extradata', (s, text) => (s.curExtraData.value = trimspace(text))],
    [
      'sensorid.tanksensormapping',
      (s, text) => (s.curTankSensorMapping.sensorId = toInt16(atoi(text))),
    ],
    [
      'cylinderindex.tanksensormapping',
      (s, text) => (s.curTankSensorMapping.cylinderIndex = atoi(text) >>> 0),
    ],
    ['divemode', divemodeOf(of)],
    ['salinity', value('salinity', parseSalinity)],
    ['atmospheric', value('surfacePressure', parsePressure)],
  ];
}

function divemodeOf(of: (state: ParserState) => DiveComputer): Setter {
  return (s, text) => {
    const dc = of(s);
    dc.divemode = parseDivemode(text, dc.divemode);
  };
}

const DIVE_COMPUTER = new NameTable([
  ['date', (s, text) => (s.curDc!.when = parseDivedate(s, text, s.curDc!.when))],
  ['time', (s, text) => (s.curDc!.when = parseDivetime(s, text, s.curDc!.when))],
  ['model', (s, text) => (s.curDc!.model = trimspace(text))],
  ['deviceid', (s, text) => (s.curDc!.deviceid = parseHex(text))],
  ['diveid', (s, text) => (s.curDc!.diveid = parseHex(text))],
  ['dctype', divemodeOf((s) => s.curDc!)],
  ['no_o2sensors', (s, text) => (s.curDc!.noO2sensors = atoi(text) & 0xff)],
  ...dcDataFields((s) => s.curDc!),
]);

/** Of the cylinder that is being read, which is the last one. Nothing if there is none. */
const cylinder =
  (set: (cylinder: Cylinder, text: string, state: ParserState) => void): Setter =>
  (s, text) => {
    const { cylinders } = s.curDive!;
    if (cylinders.length) set(cylinders[cylinders.length - 1], text, s);
  };

const weightsystem =
  (set: (ws: WeightSystem, text: string) => void): Setter =>
  (s, text) => {
    const { weightsystems } = s.curDive!;
    if (weightsystems.length) set(weightsystems[weightsystems.length - 1], text);
  };

const diveText =
  (field: 'suit' | 'notes' | 'diveguide' | 'buddy'): Setter =>
  (s, text) => {
    s.curDive![field] = trimspace(text);
  };

const diveRating =
  (field: 'rating' | 'visibility' | 'wavesize' | 'current' | 'surge' | 'chill'): Setter =>
  (s, text) => {
    const dive = s.curDive!;
    dive[field] = parseRating(text, dive[field]);
  };

const diveValue =
  (
    field: 'userSalinity' | 'surfacePressure' | 'airtemp' | 'watertemp',
    parse: (text: string, old: number) => number,
  ): Setter =>
  (s, text) => {
    const dive = s.curDive!;
    dive[field] = parse(text, dive[field]);
  };

const setLatitude: Setter = (s, text) => setDegree(s, { lat: parseDegrees(text, 0) });
const setLongitude: Setter = (s, text) => setDegree(s, { lon: parseDegrees(text, 0) });
const setDiveSiteName: Setter = (s, text) => addDiveSite(text, s.curDive!, s);

function setDiveWhen(parse: (state: ParserState, text: string, old: number) => number): Setter {
  return (s, text) => {
    const dive = s.curDive!;
    dive.when = parse(s, text, dive.when);
  };
}

const DIVE = new NameTable([
  [
    'divesiteid',
    (s, text) => {
      const site = getByUuid(s.log.sites, parseHex(text));
      if (site) addDiveToSite(site, s.curDive!);
    },
  ],
  ['number', (s, text) => (s.curDive!.number = atoi(text))],
  ['tags', (s, text) => parseTags(text, s.curDive!.tags)],
  ['tripflag', (s, text) => (s.curDive!.notrip = text === 'NOTRIP')],
  ['date', setDiveWhen(parseDivedate)],
  ['time', setDiveWhen(parseDivetime)],
  ['datetime', setDiveWhen(parseDivedatetime)],
  ...dcDataFields((s) => s.curDive!.dcs[0]),
  ['filename.picture', (s, text) => (s.curPicture.filename = trimspace(text))],
  ['offset.picture', (s, text) => (s.curPicture.offset = parseOffset(text))],
  ['gps.picture', (s, text) => (s.curPicture.location = parseLocation(text))],
  [
    'cylinderstartpressure',
    (s, text) => (getOrCreateCylinder(s.curDive!, 0).start = parsePressure(text, 0)),
  ],
  [
    'cylinderendpressure',
    (s, text) => (getOrCreateCylinder(s.curDive!, 0).end = parsePressure(text, 0)),
  ],
  ['gps', setGpsInDive],
  ['latitude', setLatitude],
  ['sitelat', setLatitude],
  ['lat', setLatitude],
  ['longitude', setLongitude],
  ['sitelon', setLongitude],
  ['lon', setLongitude],
  ['location', setDiveSiteName],
  ['name.dive', setDiveSiteName],
  ['suit', diveText('suit')],
  ['divesuit', diveText('suit')],
  ['notes', diveText('notes')],
  ['diveguide', diveText('diveguide')],
  ['divemaster', diveText('diveguide')],
  ['buddy', diveText('buddy')],
  ['watersalinity', diveValue('userSalinity', parseSalinity)],
  ['rating.dive', diveRating('rating')],
  ['visibility.dive', diveRating('visibility')],
  ['wavesize.dive', diveRating('wavesize')],
  ['current.dive', diveRating('current')],
  ['surge.dive', diveRating('surge')],
  ['chill.dive', diveRating('chill')],
  ['airpressure.dive', diveValue('surfacePressure', parsePressure)],
  ['description.weightsystem', weightsystem((ws, text) => (ws.description = trimspace(text)))],
  ['weight.weightsystem', weightsystem((ws, text) => (ws.weight = parseMilli(text, ws.weight)))],
  ['weight', (s, text) => s.curDive!.weightsystems.push(new WeightSystem(parseMilli(text, 0)))],
  ['size.cylinder', cylinder((cyl, text) => (cyl.size = parseMilli(text, cyl.size)))],
  [
    'workpressure.cylinder',
    cylinder((cyl, text) => (cyl.workingpressure = parsePressure(text, cyl.workingpressure))),
  ],
  ['description.cylinder', cylinder((cyl, text) => (cyl.description = trimspace(text)))],
  ['start.cylinder', cylinder((cyl, text) => (cyl.start = parsePressure(text, cyl.start)))],
  ['end.cylinder', cylinder((cyl, text) => (cyl.end = parsePressure(text, cyl.end)))],
  ['use.cylinder', cylinder(setCylinderUse)],
  ['depth.cylinder', cylinder((cyl, text) => (cyl.depth = parseMilli(text, cyl.depth)))],
  ['o2', cylinder((cyl, text) => (cyl.gasmix = withO2(cyl.gasmix, parseGasPercent, text)))],
  ['o2percent', cylinder((cyl, text) => (cyl.gasmix = withO2(cyl.gasmix, parseGasPercent, text)))],
  ['he', cylinder((cyl, text) => (cyl.gasmix = withHe(cyl.gasmix, parseGasPercent, text)))],
  ['air.divetemperature', diveValue('airtemp', parseTemperature)],
  ['water.divetemperature', diveValue('watertemp', parseTemperature)],
  ['invalid', (s, text) => (s.curDive!.invalid = atoi(text) !== 0)],
]);

function setCylinderUse(cyl: Cylinder, text: string, state: ParserState): void {
  cyl.cylinderUse = cylinderuseFromText(trimspace(text)) as CylinderUse;
  if (cyl.cylinderUse === CylinderUse.OXYGEN) {
    state.o2pressureSensor = state.curDive!.cylinders.length - 1;
  }
}

const TRIP = new NameTable([
  ['location', (s, text) => (s.curTrip!.location = trimspace(text))],
  ['notes', (s, text) => (s.curTrip!.notes = trimspace(text))],
]);

/** `entry()`: what the names mean where the state is at. Null if they mean nothing there. */
function tableFor(state: ParserState): NameTable | null {
  if (state.inUserid) return null;
  if (state.inSettings) return SETTINGS;
  if (state.curDiveSite) return DIVE_SITE;
  if (state.inFilterConstraint) return FILTER_CONSTRAINT;
  if (state.inFulltext) return FULLTEXT;
  if (state.curFilter) return FILTER;
  if (state.eventActive) return EVENT;
  if (state.inSample) return SAMPLE;
  if (state.curDc) return DIVE_COMPUTER;
  if (state.curDive) return DIVE;
  if (state.curTrip) return TRIP;
  return null;
}

// --- Elements ---------------------------------------------------------------------------

type Step = (state: ParserState) => void;
type Nesting = { start: Step; end: Step };

const nothing = (): void => {};

/** Of an element that belongs to a dive. Outside of one it does not count; C++ crashes. */
const ofDive = (start: Step, end: Step = nothing): Nesting => ({
  start: (state) => (state.curDive ? start(state) : undefined),
  end: (state) => (state.curDive ? end(state) : undefined),
});

const DIVE_NESTING: Nesting = { start: diveStart, end: diveEnd };
const SAMPLE_NESTING = ofDive(sampleStart, sampleEnd);
const CYLINDER_NESTING = ofDive(cylinderStart);

/** What begins and ends with an element. The names are as they are written. */
const NESTING = new Map<string, Nesting>([
  ['fingerprint', { start: fingerprintSettingsStart, end: fingerprintSettingsEnd }],
  ['divecomputerid', { start: dcSettingsStart, end: dcSettingsEnd }],
  ['settings', { start: settingsStart, end: settingsEnd }],
  ['site', { start: diveSiteStart, end: diveSiteEnd }],
  ['filterpreset', { start: filterPresetStart, end: filterPresetEnd }],
  ['fulltext', { start: fulltextStart, end: fulltextEnd }],
  ['constraint', { start: filterConstraintStart, end: filterConstraintEnd }],
  ['dive', DIVE_NESTING],
  ['Dive', DIVE_NESTING],
  ['trip', { start: tripStart, end: tripEnd }],
  ['sample', SAMPLE_NESTING],
  ['waypoint', SAMPLE_NESTING],
  ['SAMPLE', SAMPLE_NESTING],
  ['reading', SAMPLE_NESTING],
  ['P', SAMPLE_NESTING],
  ['event', ofDive(eventStart, eventEnd)],
  ['mix', CYLINDER_NESTING],
  ['gasmix', CYLINDER_NESTING],
  ['cylinder', CYLINDER_NESTING],
  ['weightsystem', ofDive(wsStart)],
  ['divecomputer', ofDive(divecomputerStart, divecomputerEnd)],
  ['userid', { start: useridStart, end: useridStop }],
  ['picture', ofDive(nothing, pictureEnd)],
  ['extradata', ofDive(extraDataStart, extraDataEnd)],
  ['tanksensormapping', ofDive(tankSensorMappingStart, tankSensorMappingEnd)],
]);

/** `traverse()`: takes the elements of a logbook as they come and puts them into the log. */
class LogbookHandler implements XmlHandler {
  private readonly names: string[] = [];
  private readonly nestings: (Nesting | undefined)[] = [];
  private table: NameTable | null;

  constructor(private readonly state: ParserState) {
    this.table = tableFor(state);
  }

  open(name: string, attributes: string[]): void {
    const nesting = NESTING.get(name);
    if (nesting !== undefined) {
      nesting.start(this.state);
      this.table = tableFor(this.state);
    }
    this.names.push(name);
    this.nestings.push(nesting);
    const { table } = this;
    if (table === null || attributes.length === 0) return;
    const known = table.within(name);
    for (let i = 0; i < attributes.length; i += 2) {
      let set = known.get(attributes[i]);
      if (set === undefined) set = table.resolve(known, attributes[i], name);
      if (set !== null && !isBlank(attributes[i + 1])) set(this.state, attributes[i + 1]);
    }
  }

  text(value: string): void {
    const { table, names } = this;
    if (table === null || isBlank(value)) return;
    const own = names[names.length - 1];
    const holder = names.length > 1 ? names[names.length - 2] : '';
    const known = table.within(holder);
    let set = known.get(own);
    if (set === undefined) set = table.resolve(known, own, holder);
    if (set !== null) set(this.state, value);
  }

  close(): void {
    this.names.pop();
    const nesting = this.nestings.pop();
    if (nesting === undefined) return;
    nesting.end(this.state);
    this.table = tableFor(this.state);
  }
}

// --- Stylesheets ------------------------------------------------------------------------

type ImportStylesheet = {
  /** The root element, in any case. */
  root: string;
  file: string;
  /** Has to be there as well, where the same root is that of several programs. */
  attribute?: string;
  /**
   * Producers of UDDF do not agree on its namespace, so that the stylesheet is for a document
   * without one.
   */
  stripUddfNamespace?: boolean;
};

const IMPORT_STYLESHEETS: readonly ImportStylesheet[] = [
  { root: 'suunto', file: 'SuuntoSDM.xslt' },
  { root: 'dive', file: 'SuuntoDM4.xslt', attribute: 'xmlns' },
  { root: 'dive', file: 'shearwater.xslt', attribute: 'version' },
  { root: 'jdivelog', file: 'jdivelog2subsurface.xslt' },
  { root: 'dives', file: 'MacDive.xslt' },
  { root: 'divelogsdata', file: 'divelogs.xslt' },
  { root: 'uddf', file: 'uddf.xslt', stripUddfNamespace: true },
  { root: 'profile', file: 'udcf.xslt' },
  { root: 'divinglog', file: 'DivingLog.xslt' },
  { root: 'csv', file: 'csv2xml.xslt' },
  { root: 'sensuscsv', file: 'sensuscsv.xslt' },
  { root: 'subsurfacecsv', file: 'subsurfacecsv.xslt' },
  { root: 'manualcsv', file: 'manualcsv2xml.xslt' },
  { root: 'logbook', file: 'DiveLog.xslt' },
  { root: 'av1', file: 'av1.xslt' },
  { root: 'exporttrak', file: 'Mares.xslt' },
];

/** What a document with this root needs. `attributes` are its names, as written. */
function importStylesheet(
  root: string,
  attributes: readonly string[],
): ImportStylesheet | undefined {
  const has = (wanted: string): boolean =>
    attributes.some((name) =>
      wanted === 'xmlns' ? /^xmlns(:|$)/.test(name) : localName(name) === wanted,
    );
  const name = localName(root).toLowerCase();
  return IMPORT_STYLESHEETS.find(
    (info) => info.root === name && (!info.attribute || has(info.attribute)),
  );
}

/** One of a version of UDDF, be it one that is yet to come. */
const isUddfNamespace = (uri: string): boolean =>
  /^http:\/\/www\.streit\.cc\/uddf\/\d+(\.\d+)*\/$/.test(uri);

/** `test_xslt_transforms()`: the document as a logbook, which ours already is. */
export function* applyImportStylesheet(
  document: XmlDocument,
  params: XmlParams = {},
): Steps<XmlDocument | null> {
  const root = rootElement(document);
  if (!root) return null;
  const attributes = [
    ...root.namespaces.map(({ prefix }) => (prefix ? `xmlns:${prefix}` : 'xmlns')),
    ...root.attributes.map(({ name }) => name),
  ];
  const info = importStylesheet(root.name, attributes);
  if (!info) return document;
  // The root of our oldest logbooks is that of MacDive's.
  const first = root.children.find((child) => child.type === 'element');
  if (first && attributeOf(first, 'name')?.toLowerCase() === 'subsurface') return document;
  if (info.stripUddfNamespace) stripNamespaces(document, isUddfNamespace);
  try {
    const logbook = yield* transformSteps(info.file, document, params);
    return typeof logbook === 'string' ? null : logbook;
  } catch (error) {
    if (!(error instanceof XsltError)) throw error;
    reportError(`${info.file}: ${error.message}`);
    return null;
  }
}

// --- Files ------------------------------------------------------------------------------------

const IGNORE_ALL: XmlHandler = { open: nothing, text: nothing, close: nothing };

/** What the log has now. The function returned puts it back. */
function remember(log: DiveLog): () => void {
  const { dives, trips, sites, devices, filterPresets, autogroup } = log;
  const before = {
    dives: [...dives],
    trips: [...trips],
    sites: [...sites],
    devices: [...devices],
    filterPresets: [...filterPresets],
    autogroup,
  };
  const fingerprints = [...core.fingerprints];
  return () => {
    Object.assign(log, before);
    core.fingerprints.splice(0, Infinity, ...fingerprints);
  };
}

/**
 * Reads the XML of any program there is a stylesheet for into `log`, whose dives are added to.
 * Returns 0, or -1 if the text is not well formed. The log is then as before.
 */
export function* parseXmlBuffer(
  text: string,
  url: string,
  log: DiveLog,
  params: XmlParams = {},
): Steps<number> {
  const failed = (): number => {
    reportError(`Failed to parse '${url}'`);
    return -1;
  };

  const root = readRoot(text);
  const attributes = root ? root.attributes.filter((_, i) => i % 2 === 0) : [];
  if (root && importStylesheet(root.name, attributes)) {
    const { document } = yield* parseDocument(text);
    if (!document) return failed();
    const logbook = yield* applyImportStylesheet(document, params);
    const state = new ParserState(log);
    diveStart(state);
    if (logbook) walkDocument(logbook, new LogbookHandler(state));
    diveEnd(state);
    return 0;
  }

  // What is read goes into the log at once. Of a log that is not empty, a dive site may be
  // changed, which cannot be taken back: that one is only read if all is well.
  if (log.dives.length || log.sites.length) {
    const { errors } = yield* parseXml(text, IGNORE_ALL);
    if (errors.length) return failed();
  }
  const undo = remember(log);
  const state = new ParserState(log);
  diveStart(state);
  const { errors } = yield* parseXml(text, new LogbookHandler(state));
  if (errors.length) {
    undo();
    return failed();
  }
  diveEnd(state);
  return 0;
}

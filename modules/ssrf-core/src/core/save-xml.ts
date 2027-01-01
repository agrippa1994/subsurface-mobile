// AI-generated (Claude)
// Port of core/save-xml.cpp: from the model to the file. What comes out is the same, byte for
// byte, as from the desktop, which opens the file as its own.
//
// What appends to a buffer there returns a string here. Adding short strings to one variable
// is what both engines are good at.

import { calculateStringHash } from './libdivecomputer';
import { deviceUsedBySelectedDive, fingerprintHex } from './device';
import {
  dcAirtemp,
  dcWatertemp,
  getGasmixFromEvent,
  getTankSensorMappingsForStorage,
  unFixupSurfacePressure,
} from './dive';
import { isEmpty, isSelected } from './divesite';
import { cylinderuseText } from './equipment';
import { DIVEMODE_TEXT, isGaschange } from './event';
import {
  hex8,
  minutesAndSeconds,
  putDepth,
  putDuration,
  putLocation,
  putMilli,
  putPressure,
  putSalinity,
  putTemperature,
  quoted,
} from './format';
import { DiveMode, type GasMix } from './gas';
import {
  CylinderUse,
  NUM_GAS_USE,
  state,
  TaxonomyCategory,
  type Cylinder,
  type Device,
  type Dive,
  type DiveComputer,
  type DiveEvent,
  type DiveLog,
  type DiveSite,
  type DiveTrip,
  type FilterPreset,
  type FingerprintRecord,
  type Picture,
  type TagList,
} from './model';
import {
  DC_REPORTED_PPO2,
  MAX_O2_SENSORS,
  MAX_SENSORS,
  NO_SENSOR,
  type Column,
  type SampleTable,
} from './samples';
import { trimspace } from './subsurface-string';
import { formatDate, formatTime, utcMkdate } from './time';
import { date as tripDate } from './trip';
import { DATAFORMAT_VERSION } from './version';

// --- Texts -------------------------------------------------------------------------------

/** show_utf8(): the trimmed text between `pre` and `post`, nothing if there is none. */
function showText(text: string, pre: string, post: string, isAttribute: boolean): string {
  const trimmed = trimspace(text);
  return trimmed ? pre + quoted(trimmed, isAttribute) + post : '';
}

const showAttribute = (text: string, pre: string): string => showText(text, pre, "'", true);

/** Letters become x, for a log that is given to others to look into. */
const blankOut = (text: string, anonymize: boolean): string =>
  anonymize ? text.replace(/[A-Z]/g, 'X').replace(/[a-z]/g, 'x') : text;

function showDate(when: number): string {
  const tm = utcMkdate(when);
  return ` date='${formatDate(tm)}' time='${formatTime(tm)}'`;
}

const showInteger = (value: number, pre: string): string => ` ${pre}${value}'`;
const showIndex = (value: number, pre: string): string => (value ? showInteger(value, pre) : '');

// --- A dive ---------------------------------------------------------------------------------

function saveTags(tags: TagList): string {
  return tags.length ? ` tags='${tags.map((tag) => quoted(tag, true)).join(', ')}'` : '';
}

const percent = (permille: number): string => `${Math.trunc(permille / 10)}.${permille % 10}%`;

function putGasmix({ o2, he }: GasMix): string {
  if (!o2) return '';
  return ` o2='${percent(o2)}'` + (he ? ` he='${percent(he)}'` : '');
}

function saveCylinder(cylinder: Cylinder): string {
  const use = cylinder.cylinderUse;
  let out = '  <cylinder';
  if (cylinder.size) out += putMilli(" size='", cylinder.size, " l'");
  out += putPressure(cylinder.workingpressure, " workpressure='", " bar'");
  out += showAttribute(cylinder.description, " description='");
  out += putGasmix(cylinder.gasmix);
  out += putPressure(cylinder.start, " start='", " bar'");
  out += putPressure(cylinder.end, " end='", " bar'");
  if (use > CylinderUse.OC_GAS && use < NUM_GAS_USE) {
    out += showAttribute(cylinderuseText[use], " use='");
  }
  out += putDepth(cylinder.depth, " depth='", " m'");
  return `${out} />\n`;
}

function saveOverview(dive: Dive, anonymize: boolean): string {
  const element = (name: string, text: string): string =>
    showText(blankOut(text, anonymize), `  <${name}>`, `</${name}>\n`, false);
  return (
    element('divemaster', dive.diveguide) +
    element('buddy', dive.buddy) +
    element('notes', dive.notes) +
    element('suit', dive.suit)
  );
}

/** Only what the dive computers do not say as well. */
function saveDiveTemperature(dive: Dive): string {
  const air = dive.airtemp !== dcAirtemp(dive);
  const water = dive.watertemp !== dcWatertemp(dive);
  if ((!dive.airtemp && !dive.watertemp) || (!air && !water)) return '';
  let out = '  <divetemperature';
  if (air) out += putTemperature(dive.airtemp, " air='", " C'");
  if (water) out += putTemperature(dive.watertemp, " water='", " C'");
  return `${out}/>\n`;
}

// --- Samples ----------------------------------------------------------------------------------

/**
 * A field that is written whenever it changes. `written` is the last value that was, starting
 * with that of a sample of defaults.
 */
type Changing = {
  column: Column;
  written: number;
  text: (value: number) => string;
  /** 0 is no value, so that it is neither written nor remembered. */
  skipsZero: boolean;
};

const inMinutes =
  (name: string): ((seconds: number) => string) =>
  (seconds) =>
    ` ${name}='${minutesAndSeconds(seconds)} min'`;
const inMilli =
  (name: string, unit: string): ((value: number) => string) =>
  (value) =>
    putMilli(` ${name}='`, value, ` ${unit}'`);

/** In the order they are written, without those no sample has a value for. */
function changingFields(samples: SampleTable): Changing[] {
  const changes = (
    column: Column,
    text: (value: number) => string,
    skipsZero = false,
  ): Changing => ({ column, written: column.initial, text, skipsZero });
  const o2sensors = samples.o2sensor
    .slice(0, MAX_O2_SENSORS)
    .map((column, i) => changes(column, inMilli(`sensor${i + 1}`, 'bar'), true));
  return [
    changes(samples.ndl, inMinutes('ndl')),
    changes(samples.tts, inMinutes('tts')),
    changes(samples.rbt, inMinutes('rbt')),
    changes(samples.inDeco, (value) => ` in_deco='${value}'`),
    changes(samples.stoptime, inMinutes('stoptime')),
    changes(samples.stopdepth, inMilli('stopdepth', 'm')),
    changes(samples.cns, (value) => ` cns='${value}%'`),
    ...o2sensors,
    changes(samples.o2sensor[DC_REPORTED_PPO2], inMilli('dc_supplied_ppo2', 'bar'), true),
    changes(samples.setpoint, inMilli('po2', 'bar')),
    changes(samples.heartbeat, (value) => showIndex(value, "heartbeat='")),
    changes(samples.bearing, (value) => showIndex(value, "bearing='")),
  ].filter(({ column }) => column.used);
}

function saveSamples(samples: SampleTable): string {
  const { length, time, depth, temperature, pressure, sensor } = samples;
  const fields = changingFields(samples);
  const slots: number[] = [];
  for (let slot = 0; slot < MAX_SENSORS; slot += 1) if (pressure[slot].used) slots.push(slot);
  const lastSensor = new Int32Array(MAX_SENSORS);
  const lastPressure = new Int32Array(MAX_SENSORS);
  let lastTemperature = 0;

  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += `  <sample time='${minutesAndSeconds(time.get(i))} min'`;
    out += putMilli(" depth='", depth.get(i), " m'");
    const mkelvin = temperature.get(i);
    if (mkelvin !== 0 && mkelvin !== lastTemperature) {
      out += putTemperature(mkelvin, " temp='", " C'");
      lastTemperature = mkelvin;
    }
    for (let k = 0; k < slots.length; k += 1) {
      const slot = slots[k];
      const mbar = pressure[slot].get(i);
      if (mbar === 0) continue;
      const id = sensor[slot].get(i);
      if (id === NO_SENSOR || (id === lastSensor[slot] && mbar === lastPressure[slot])) continue;
      out += putMilli(` pressure${id}='`, mbar, " bar'");
      lastSensor[slot] = id;
      lastPressure[slot] = mbar;
    }
    for (let k = 0; k < fields.length; k += 1) {
      const field = fields[k];
      const value = field.column.get(i);
      if (value === field.written || (value === 0 && field.skipsZero)) continue;
      out += field.text(value);
      field.written = value;
    }
    out += ' />\n';
  }
  return out;
}

// --- A dive computer ---------------------------------------------------------------------------

function saveEvent(dive: Dive, dc: DiveComputer, ev: DiveEvent): string {
  let out = `  <event time='${minutesAndSeconds(ev.time)} min'`;
  out += showIndex(ev.type, "type='") + showIndex(ev.flags, "flags='");
  out +=
    ev.name === 'modechange'
      ? showAttribute(DIVEMODE_TEXT[ev.value] ?? '', " divemode='")
      : showIndex(ev.value, "value='");
  out += showAttribute(ev.name, " name='");
  if (isGaschange(ev)) {
    if (ev.gasIndex >= 0) out += showInteger(ev.gasIndex, "cylinder='");
    out += putGasmix(getGasmixFromEvent(dive, ev, dc)[0]);
  }
  return `${out} />\n`;
}

function saveDc(dive: Dive, dc: DiveComputer): string {
  let out = '  <divecomputer';
  out += showAttribute(dc.model, " model='");
  out += putDuration(dc.lastManualTime, " last-manual-time='", " min'");
  if (dc.deviceid) out += ` deviceid='${hex8(dc.deviceid)}'`;
  if (dc.diveid) out += ` diveid='${hex8(dc.diveid)}'`;
  if (dc.when && dc.when !== dive.when) out += showDate(dc.when);
  if (dc.duration !== dive.dcs[0].duration) {
    out += putDuration(dc.duration, " duration='", " min'");
  }
  if (dc.divemode !== DiveMode.OC) {
    out += showAttribute(DIVEMODE_TEXT[dc.divemode] ?? '', " dctype='");
    if (dc.noO2sensors) out += ` no_o2sensors='${dc.noO2sensors}'`;
  }
  out += '>\n';

  if (dc.maxdepth || dc.meandepth) {
    out += `  <depth${putDepth(dc.maxdepth, " max='", " m'")}`;
    out += `${putDepth(dc.meandepth, " mean='", " m'")} />\n`;
  }
  if (dc.airtemp || dc.watertemp) {
    out += `  <temperature${putTemperature(dc.airtemp, " air='", " C'")}`;
    out += `${putTemperature(dc.watertemp, " water='", " C'")} />\n`;
  }
  out += putPressure(dc.surfacePressure, "  <surface pressure='", " bar' />\n");
  out += putSalinity(dc.salinity, "  <water salinity='", " g/l' />\n");
  out += putDuration(dc.surfacetime, '  <surfacetime>', ' min</surfacetime>\n');
  for (const { key, value } of dc.extraData) {
    if (!key || !value) continue;
    out += `  <extradata${showAttribute(key, " key='")}${showAttribute(value, " value='")} />\n`;
  }
  for (const { sensorId, cylinderIndex } of getTankSensorMappingsForStorage(dive, dc)) {
    out += `  <tanksensormapping${showInteger(sensorId, "sensorid='")}`;
    out += `${showInteger(cylinderIndex | 0, "cylinderindex='")} />\n`;
  }
  for (const ev of dc.events) out += saveEvent(dive, dc, ev);
  out += saveSamples(dc.samples);
  return `${out}  </divecomputer>\n`;
}

function savePicture({ filename, offset, location }: Picture): string {
  let out = `  <picture filename='${quoted(filename, true)}'`;
  if (offset) {
    out += ` offset='${offset < 0 ? '-' : '+'}${minutesAndSeconds(Math.abs(offset))} min'`;
  }
  return `${out}${putLocation(location, " gps='", "'")}/>\n`;
}

/** `save_one_dive_to_mb()` */
export function saveOneDive(dive: Dive, anonymize = false): string {
  const surfacePressure = unFixupSurfacePressure(dive);
  const duration = dive.dcs[0].duration;
  let out = '<dive';
  if (dive.number) out += ` number='${dive.number}'`;
  if (dive.notrip) out += " tripflag='NOTRIP'";
  if (dive.rating) out += ` rating='${dive.rating}'`;
  if (dive.visibility) out += ` visibility='${dive.visibility}'`;
  if (dive.wavesize) out += ` wavesize='${dive.wavesize}'`;
  if (dive.current) out += ` current='${dive.current}'`;
  if (dive.surge) out += ` surge='${dive.surge}'`;
  if (dive.chill) out += ` chill='${dive.chill}'`;
  if (dive.invalid) out += " invalid='1'";

  // These three are computed and not read again. They are for other programs.
  if (dive.sac > 100) {
    const rest = dive.sac % 1000;
    out += ` sac='${(dive.sac - rest) / 1000}.${String(rest).padStart(3, '0')} l/min'`;
  }
  if (dive.otu) out += ` otu='${dive.otu}'`;
  if (dive.maxcns > 0) out += ` cns='${dive.maxcns}%'`;

  out += saveTags(dive.tags);
  if (dive.diveSite) out += ` divesiteid='${siteId(dive.diveSite)}'`;
  out += putSalinity(dive.userSalinity, " watersalinity='", " g/l'");
  out += showDate(dive.when);
  out += putPressure(surfacePressure, " airpressure='", " bar'");
  if (duration > 0) out += ` duration='${minutesAndSeconds(duration)} min'`;
  out += '>\n';

  out += saveOverview(dive, anonymize);
  for (const cylinder of dive.cylinders) out += saveCylinder(cylinder);
  for (const { weight, description } of dive.weightsystems) {
    out += `  <weightsystem${putMilli(" weight='", weight, " kg'")}`;
    out += `${showAttribute(description, " description='")} />\n`;
  }
  out += saveDiveTemperature(dive);
  for (const dc of dive.dcs) out += saveDc(dive, dc);
  for (const picture of dive.pictures) out += savePicture(picture);
  return `${out}</dive>\n`;
}

// --- The rest of a log -----------------------------------------------------------------------

/** "%8x" */
const siteId = (site: DiveSite): string => site.uuid.toString(16).padStart(8, ' ');

export function saveOneDiveSite(site: DiveSite, anonymize = false): string {
  const attribute = (text: string, pre: string): string =>
    showAttribute(blankOut(text, anonymize), pre);
  let out = `<site uuid='${siteId(site)}'`;
  out += attribute(site.name, " name='");
  out += putLocation(site.location, " gps='", "'");
  out += attribute(site.description, " description='");
  out += '>\n';
  out += showText(blankOut(site.notes, anonymize), '  <notes>', ' </notes>\n', false);
  for (const { category, origin, value } of site.taxonomy) {
    if (category === TaxonomyCategory.NONE || !value) continue;
    out += `  <geo cat='${category}' origin='${origin}'${attribute(value, " value='")}/>\n`;
  }
  return `${out}</site>\n`;
}

/** Nothing for a device whose name says no more than its model. */
function saveDevice({ model, serialNumber, nickName }: Device): string {
  if (!nickName || !serialNumber || model === nickName) return '';
  return (
    `<divecomputerid${showAttribute(model, " model='")}` +
    ` deviceid='${hex8(calculateStringHash(serialNumber))}'` +
    showAttribute(serialNumber, " serial='") +
    `${showAttribute(nickName, " nickname='")}/>\n`
  );
}

const saveFingerprint = (record: FingerprintRecord): string =>
  `<fingerprint model='${hex8(record.model)}' serial='${hex8(record.serial)}'` +
  ` deviceid='${hex8(record.deviceId)}' diveid='${hex8(record.diveId)}'` +
  ` data='${fingerprintHex(record)}'/>\n`;

function saveFilterPreset(preset: FilterPreset): string {
  let out = ` <filterpreset${showAttribute(preset.name, " name='")}>\n`;
  if (preset.fulltext) {
    out += `  <fulltext mode='${preset.fulltextMode}'>`;
    out += showText(preset.fulltext, '', '</fulltext>\n', false);
  }
  for (const { type, stringMode, rangeMode, negate, data } of preset.constraints) {
    out += `  <constraint type='${type}'`;
    out += showAttribute(stringMode, " string_mode='") + showAttribute(rangeMode, " range_mode='");
    if (negate) out += " negate='1'";
    out += `>${showText(data, '', '', false)}</constraint>\n`;
  }
  return `${out} </filterpreset>\n`;
}

/** The dives of each trip, in the order of the log. */
function divesByTrip(dives: readonly Dive[]): Map<DiveTrip, Dive[]> {
  const byTrip = new Map<DiveTrip, Dive[]>();
  for (const dive of dives) {
    if (!dive.divetrip) continue;
    const known = byTrip.get(dive.divetrip);
    if (known) known.push(dive);
    else byTrip.set(dive.divetrip, [dive]);
  }
  return byTrip;
}

function saveTripStart(trip: DiveTrip, anonymize: boolean): string {
  return (
    `<trip${showDate(tripDate(trip))}` +
    `${showAttribute(blankOut(trip.location, anonymize), " location='")}>\n` +
    showText(blankOut(trip.notes, anonymize), '<notes>', '</notes>\n', false)
  );
}

/**
 * The file, in pieces that are to be joined. `writeDive` is for who has the text of a dive
 * already; each dive is a piece of its own.
 */
export function saveDivesBuffer(
  log: DiveLog,
  selectOnly: boolean,
  anonymize: boolean,
  writeDive: (dive: Dive) => string = (dive) => saveOneDive(dive, anonymize),
): string[] {
  let head = `<divelog program='subsurface' version='${DATAFORMAT_VERSION}'>\n<settings>\n`;
  for (const device of log.devices) {
    if (!selectOnly || deviceUsedBySelectedDive(log.dives, device)) head += saveDevice(device);
  }
  for (const record of state.fingerprints) head += saveFingerprint(record);
  if (log.autogroup) head += "  <autogroup state='1' />\n";
  const parts = [`${head}</settings>\n<divesites>\n`];

  for (const site of log.sites) {
    if (isEmpty(site) || (selectOnly && !isSelected(site))) continue;
    parts.push(saveOneDiveSite(site, anonymize));
  }
  parts.push('</divesites>\n<dives>\n');

  if (log.filterPresets.length) {
    parts.push('<filterpresets>\n', ...log.filterPresets.map(saveFilterPreset));
    parts.push('</filterpresets>\n');
  }

  // A trip comes where its first dive does, with all of its dives.
  const dives = selectOnly ? log.dives.filter((dive) => dive.selected) : log.dives;
  const byTrip = divesByTrip(dives);
  for (const dive of dives) {
    const trip = dive.divetrip;
    if (!trip) {
      parts.push(writeDive(dive));
      continue;
    }
    const divesOfTrip = byTrip.get(trip);
    if (!divesOfTrip) continue;
    byTrip.delete(trip);
    parts.push(saveTripStart(trip, anonymize));
    for (const other of divesOfTrip) parts.push(writeDive(other));
    parts.push('</trip>\n');
  }
  parts.push('</dives>\n</divelog>\n');
  return parts;
}

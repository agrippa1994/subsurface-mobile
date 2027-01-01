// AI-generated (Claude)
// Port of core/import-suunto.cpp: the databases of Suunto DM4 and DM5. What it asks of SQLite
// is done here by reading whole tables (sqlite.ts) and joining them. A dive takes its rows in
// the order SQLite gives them in, which comes from the indexes both programs make.
//
// C++ reads on past the end of a profile that is shorter than the dive. Here the samples end
// where the profile does.

import { createDeviceNode } from './device';
import { DiveMode, type GasMix } from './gas';
import type { Cylinder, Dive, DiveLog } from './model';
import { idiv, lrint } from './numeric';
import {
  cylinderStart,
  diveEnd,
  diveStart,
  eventEnd,
  eventStart,
  ParserState,
  SampleField,
  sampleEnd,
  sampleStart,
} from './parse';
import { SqliteError, type SqliteDatabase, type SqlValue } from './sqlite';
import type { Steps } from './steps';
import { atoi, permissiveStrtod } from './strtod';
import { trimspace } from './subsurface-string';
import { taglistAddTag } from './tag';
import { cToMkelvin } from './units';

// --- Values ------------------------------------------------------------------------------
// C++ gets every value as text, and converts that. What is not there is null.

function toText(value: SqlValue): string {
  if (value === null || value instanceof Uint8Array) return '';
  const text = String(value);
  // A string of C ends here.
  const end = text.indexOf('\0');
  return end < 0 ? text : text.slice(0, end);
}

function toInteger(value: SqlValue): number {
  return typeof value === 'number' ? value | 0 : atoi(toText(value));
}

const toNumber = (value: SqlValue): number =>
  typeof value === 'number' ? value : permissiveStrtod(toText(value));

/** To the base unit, which has 1,000 to the unit of the database. */
const thousandths = (value: SqlValue): number => lrint(toNumber(value) * 1000) | 0;

/** Of anything but a blob, no bytes. */
const toBytes = (value: SqlValue): DataView =>
  value instanceof Uint8Array
    ? new DataView(value.buffer, value.byteOffset, value.byteLength)
    : new DataView(new ArrayBuffer(0));

/** Metres in a 32 bit float, to mm with its precision. */
const metresToMm = (metres: number): number => lrint(Math.fround(metres * 1000.0)) | 0;

const TICKS_PER_SECOND = 10000000;
/** From year 1 to 1970. */
const YEAR_1_TO_EPOCH = 62135596800;

/** From .NET's ticks of 100 ns since year 1. */
function ticksToTimestamp(ticks: SqlValue): number {
  let value = ticks;
  if (typeof value === 'string') {
    const digits = /^\s*[+-]?\d+/.exec(value);
    value = digits ? BigInt(digits[0].trim()) : 0;
  }
  const seconds =
    typeof value === 'bigint'
      ? Number(value / BigInt(TICKS_PER_SECOND))
      : Math.trunc((typeof value === 'number' ? value : 0) / TICKS_PER_SECOND);
  return seconds - YEAR_1_TO_EPOCH;
}

// --- Queries -----------------------------------------------------------------------------

/** One row of a table, by the name of the column. */
type Row = (column: string) => SqlValue;

/** Throws if the table or a column is not there, as SQLite would refuse the query then. */
function* rowsOf(db: SqliteDatabase, name: string, columns: string[]): Generator<Row, void, void> {
  const table = db.table(name);
  if (!table) throw new SqliteError(`no such table: ${name}`);
  const places = new Map<string, number>();
  for (const column of columns) {
    const index = table.indexOf(column);
    if (index < 0) throw new SqliteError(`no such column: ${column}`);
    places.set(column, index);
  }
  for (const values of table.rows()) yield (column) => values[places.get(column)!];
}

/** By the order of SQLite: null, numbers, text. */
function compareValues(a: SqlValue, b: SqlValue): number {
  const rank = (value: SqlValue) => (value === null ? 0 : typeof value === 'string' ? 2 : 1);
  const difference = rank(a) - rank(b);
  if (difference !== 0 || a === b) return difference;
  return a! < b! ? -1 : 1;
}

/**
 * The rows of a table by the value of the first of `columns`. Of one value they come by `order`,
 * and then as in the table. Read the first time, so a log without a dive needs no other table.
 */
class Lookup {
  private rows: Map<SqlValue, Row[]> | undefined;

  constructor(
    private readonly db: SqliteDatabase,
    private readonly table: string,
    private readonly columns: string[],
    private readonly order: string[] = [],
  ) {}

  get(value: SqlValue): readonly Row[] {
    this.rows ??= this.load();
    return this.rows.get(value) ?? [];
  }

  private load(): Map<SqlValue, Row[]> {
    const rows = new Map<SqlValue, Row[]>();
    for (const row of rowsOf(this.db, this.table, this.columns)) {
      const key = row(this.columns[0]);
      const group = rows.get(key);
      if (group) group.push(row);
      else rows.set(key, [row]);
    }
    // Null is not equal to itself, and joins nothing.
    rows.delete(null);
    if (this.order.length > 0) {
      for (const group of rows.values()) group.sort((a, b) => this.compare(a, b));
    }
    return rows;
  }

  private compare(a: Row, b: Row): number {
    for (const column of this.order) {
      const difference = compareValues(a(column), b(column));
      if (difference !== 0) return difference;
    }
    return 0;
  }
}

// --- What both have ------------------------------------------------------------------------

/** The event a Mark of a type is. */
const MARKS: Readonly<Record<number, string>> = {
  1: 'safety stop (mandatory)',
  3: 'deco',
  4: 'ascent',
  // Ceiling broken
  5: 'violation',
  // Mandatory safety stop ceiling error
  6: 'violation',
  7: 'below floor',
  8: 'divetime',
  9: 'maxdepth',
  // 80% and 100%
  10: 'OLF',
  11: 'OLF',
  12: 'PO2',
  13: 'airtime',
  17: 'ascent',
  18: 'ceiling',
  19: 'surface',
  20: 'deco',
  // Mandatory safety stop violation
  22: 'violation',
  30: 'tissue warning',
  // Deep stop violation
  32: 'violation',
  37: 'tank pressure',
  // Dive active, which comes when going down again from the surface.
  257: 'surface',
  259: 'Deep stop',
  260: 'Deep stop cleared',
  266: 'safety stop (mandatory)',
  // Mandatory safety stop deactivated. DM5 itself has it in the list and not in the profile.
  267: '',
};
const MARK_BOOKMARK = 258;

/** The tables that say more of a dive. */
type Details = { marks: Lookup; tags: Lookup };

const detailsOf = (db: SqliteDatabase): Details => ({
  marks: new Lookup(db, 'Mark', ['DiveId', 'MarkTime', 'Type', 'Heading'], ['MarkTime', 'Type']),
  tags: new Lookup(db, 'DiveTag', ['DiveId', 'Text']),
});

function addMarks(state: ParserState, marks: readonly Row[]): void {
  for (const mark of marks) {
    const type = mark('Type');
    const heading = mark('Heading');
    eventStart(state);
    const event = state.curEvent;
    event.time = toInteger(mark('MarkTime'));
    if (type !== null) {
      const number = toInteger(type);
      if (number === MARK_BOOKMARK) {
        event.name = heading === null ? 'bookmark' : 'heading';
        if (heading !== null) event.value = toInteger(heading);
      } else if (MARKS[number] !== undefined) {
        event.name = MARKS[number];
      } else {
        event.name = 'unknown';
        event.value = number;
      }
    }
    eventEnd(state);
  }
}

function addMarksAndTags(state: ParserState, details: Details): void {
  const { number, tags } = state.curDive!;
  addMarks(state, details.marks.get(number));
  for (const row of details.tags.get(number)) {
    if (row('Text') !== null) taglistAddTag(tags, toText(row('Text')));
  }
}

/** From percent. */
const gasmixOf = (mixture: Row): GasMix => ({
  o2: toInteger(mixture('Oxygen')) * 10,
  he: toInteger(mixture('Helium')) * 10,
});

/** What is in the same columns of Dive in both. */
const DIVE_COLUMNS = [
  'DiveId',
  'StartTime',
  'Note',
  'Duration',
  'SourceSerialNumber',
  'Source',
  'MaxDepth',
  'SampleInterval',
  'StartTemperature',
  'BottomTemperature',
  'StartPressure',
  'EndPressure',
  'SurfacePressure',
  'DiveTime',
  'ProfileBlob',
  'TemperatureBlob',
  'PressureBlob',
];

/** The dive without its cylinders and samples. */
function startDive(state: ParserState, row: Row, serial: SqlValue): Dive {
  diveStart(state);
  const dive = state.curDive!;
  const dc = dive.dcs[0];
  dive.number = toInteger(row('DiveId'));
  dive.when = ticksToTimestamp(row('StartTime'));
  dive.notes = trimspace(toText(row('Note')));
  // DiveTime is 10 to 60 s shorter. What the difference is nobody knows.
  dive.duration = toInteger(row('Duration'));
  dc.duration = toInteger(row('DiveTime'));
  createDeviceNode(
    state.log.devices,
    trimspace(toText(row('Source'))),
    trimspace(toText(serial)),
    '',
  );
  dc.maxdepth = thousandths(row('MaxDepth'));
  const [air, water] = [row('StartTemperature'), row('BottomTemperature')];
  if (air !== null) dc.airtemp = cToMkelvin(toInteger(air));
  if (water !== null) dc.watertemp = cToMkelvin(toInteger(water));
  return dive;
}

/** More than a day of them, every second. What has more is damaged. */
const MAX_SAMPLES = 100000;

/**
 * As many samples as the dive is long and the profile has. `read` fills in the one at hand.
 * Returns how many there are.
 */
function addSamples(
  state: ParserState,
  interval: number,
  hasSample: (index: number) => boolean,
  read: (index: number) => void,
): number {
  const { duration } = state.curDive!;
  let count = 0;
  while (interval > 0 && count * interval < duration && count < MAX_SAMPLES && hasSample(count)) {
    sampleStart(state);
    state.sample.set(SampleField.TIME, count * interval);
    read(count);
    sampleEnd(state);
    count += 1;
  }
  return count;
}

/** The profile as DM4 has it: float32 metres, uint8 degrees and int32 mbar, each in a blob. */
function addDm4Samples(state: ParserState, row: Row): void {
  const { sample } = state;
  const { maxdepth } = state.curDive!.dcs[0];
  const hasDepths = row('ProfileBlob') !== null;
  const depths = toBytes(row('ProfileBlob'));
  const temperatures = toBytes(row('TemperatureBlob'));
  const pressures = toBytes(row('PressureBlob'));
  // One that starts with a 0 has nothing recorded.
  const hasTemperatures = temperatures.byteLength > 0 && temperatures.getUint8(0) !== 0;
  const hasPressures = pressures.byteLength > 0 && pressures.getUint8(0) !== 0;

  addSamples(
    state,
    toInteger(row('SampleInterval')),
    (i) => !hasDepths || (i + 1) * 4 <= depths.byteLength,
    (i) => {
      const depth = hasDepths ? metresToMm(depths.getFloat32(i * 4, true)) : maxdepth;
      sample.set(SampleField.DEPTH, depth);
      if (hasTemperatures && i < temperatures.byteLength) {
        sample.set(SampleField.TEMPERATURE, cToMkelvin(temperatures.getUint8(i)));
      }
      if (hasPressures && (i + 1) * 4 <= pressures.byteLength) {
        sample.set(SampleField.PRESSURE, pressures.getInt32(i * 4, true));
      }
    },
  );
}

// --- DM4 ---------------------------------------------------------------------------------

/** Adds the dives of a DM4 database to `log`. Throws a SqliteError if it cannot be read. */
export function* parseDm4Buffer(db: SqliteDatabase, log: DiveLog): Steps<void> {
  const state = new ParserState(log);
  const details = detailsOf(db);
  const dives = new Lookup(db, 'Dive', [...DIVE_COLUMNS, 'CylinderWorkPressure']);
  const mixtures = rowsOf(db, 'DiveMixture', [
    'DiveId',
    'Size',
    'Oxygen',
    'Helium',
    'StartPressure',
    'EndPressure',
  ]);
  for (const mixture of mixtures) {
    for (const row of dives.get(mixture('DiveId'))) {
      const dive = startDive(state, row, row('SourceSerialNumber'));
      const dc = dive.dcs[0];
      const positive = (value: SqlValue) => Math.max(toInteger(value), 0);
      const cylinder = cylinderStart(state);
      cylinder.start = positive(mixture('StartPressure')) || positive(row('StartPressure'));
      cylinder.end = positive(row('EndPressure')) || positive(mixture('EndPressure'));
      cylinder.size = thousandths(mixture('Size'));
      cylinder.workingpressure = toInteger(row('CylinderWorkPressure'));
      cylinder.gasmix = gasmixOf(mixture);
      dc.surfacePressure = toInteger(row('SurfacePressure')) * 1000;

      addDm4Samples(state, row);
      addMarksAndTags(state, details);
      diveEnd(state);
    }
    yield;
  }
}

// --- DM5 ---------------------------------------------------------------------------------

/** Dive.Mode */
const MODE_CCR = 5;
/** mbar. Above it is no pressure. */
const MAX_PRESSURE = 350000;
/** ml. What DM5 shows for a size of 0. */
const DEFAULT_CYLINDER_SIZE = 12000;

function addDm5Cylinder(cylinder: Cylinder, mixture: Row): void {
  const sensible = (value: SqlValue): number => {
    const mbar = toInteger(value);
    return mbar > 0 && mbar < MAX_PRESSURE ? mbar : 0;
  };
  cylinder.start = sensible(mixture('StartPressure'));
  cylinder.end = sensible(mixture('EndPressure'));
  cylinder.size = thousandths(mixture('Size'));
  if (mixture('Size') !== null && toNumber(mixture('Size')) === 0 && cylinder.start) {
    cylinder.size = DEFAULT_CYLINDER_SIZE;
  }
  cylinder.gasmix = gasmixOf(mixture);
}

/** How long a sample is, by the version at the start of the blob. 1 is converted from DM4. */
const SAMPLE_SIZES: Readonly<Record<number, number>> = { 1: 16, 2: 19, 3: 23, 4: 26, 5: 30 };
const DEFAULT_SAMPLE_SIZE = 16;
/** From here on the temperature is a float32, and a whole degree before. */
const FLOAT_TEMPERATURE_VERSION = 4;
const NO_TEMPERATURE = 0x7f;

/** One blob, in which all there is of a sample comes together. Returns how many there are. */
function addDm5Samples(state: ParserState, row: Row): number {
  const { sample } = state;
  const blob = toBytes(row('SampleBlob'));
  if (blob.byteLength === 0) return 0;
  const version = blob.getUint8(0);
  const size = SAMPLE_SIZES[version] ?? DEFAULT_SAMPLE_SIZE;
  const isFloat = version >= FLOAT_TEMPERATURE_VERSION && SAMPLE_SIZES[version] !== undefined;
  const used = isFloat ? 15 : 12;

  return addSamples(
    state,
    toInteger(row('SampleInterval')),
    (i) => i * size + used <= blob.byteLength,
    (i) => {
      const at = i * size;
      sample.set(SampleField.DEPTH, metresToMm(blob.getFloat32(at + 3, true)));
      const celsius = isFloat ? blob.getFloat32(at + 11, true) : blob.getUint8(at + 11);
      if (isFloat || celsius !== NO_TEMPERATURE) {
        sample.set(SampleField.TEMPERATURE, cToMkelvin(celsius));
      }
      const mbar = blob.getUint16(at + 7, true) + blob.getUint8(at + 9) * 65536;
      if (mbar < MAX_PRESSURE) sample.set(SampleField.PRESSURE, mbar);
    },
  );
}

/** Adds the dives of a DM5 database to `log`. Throws a SqliteError if it cannot be read. */
export function* parseDm5Buffer(db: SqliteDatabase, log: DiveLog): Steps<void> {
  const state = new ParserState(log);
  const details = detailsOf(db);
  const mixtures = new Lookup(db, 'DiveMixture', [
    'DiveId',
    'DiveMixtureId',
    'Oxygen',
    'Helium',
    'Size',
    'StartPressure',
    'EndPressure',
  ]);
  const gasChanges = new Lookup(
    db,
    'DiveGasChange',
    ['DiveMixtureId', 'GasChangeTime'],
    ['GasChangeTime'],
  );
  const columns = [...DIVE_COLUMNS, 'SerialNumber', 'SampleBlob', 'Mode', 'Deleted'];
  for (const row of rowsOf(db, 'Dive', columns)) {
    if (row('Deleted') !== null) continue;
    const serial = row('SourceSerialNumber') ?? row('SerialNumber');
    const dive = startDive(state, row, serial);
    const dc = dive.dcs[0];
    dc.deviceid = toInteger(serial) >>> 0;
    dc.model = trimspace(toText(row('Source')));
    if (toInteger(row('Mode')) === MODE_CCR) dc.divemode = DiveMode.CCR;

    const ownMixtures = mixtures.get(dive.number);
    for (const mixture of ownMixtures) addDm5Cylinder(cylinderStart(state), mixture);
    dc.surfacePressure = idiv(toInteger(row('SurfacePressure')), 100);

    // A dive that came from DM4 may still have its profile as that had it.
    if (addDm5Samples(state, row) === 0) addDm4Samples(state, row);

    for (const mixture of ownMixtures) {
      for (const change of gasChanges.get(mixture('DiveMixtureId'))) {
        eventStart(state);
        const event = state.curEvent;
        event.time = toInteger(change('GasChangeTime'));
        if (mixture('Oxygen') !== null) event.name = 'gaschange';
        event.value =
          lrint(toNumber(mixture('Oxygen'))) + (lrint(toNumber(mixture('Helium'))) << 16);
        eventEnd(state);
      }
    }
    addMarksAndTags(state, details);
    diveEnd(state);
    yield;
  }
}

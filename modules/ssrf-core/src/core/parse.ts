// AI-generated (Claude)
// Port of core/parse.{h,cpp}: what the importers share. A dive is built up between start and
// end calls, which a file format maps its elements or rows to.

import { addEventToDc, addExtraData } from './divecomputer';
import { addDiveToSite, mergeSite, makeDiveSite, unregisterDiveFromDiveSite } from './divesite';
import { allocOrGet, createSite, getByGpsAndName, getByName } from './divesitetable';
import { createDeviceNode, createFingerprintNodeFromHex } from './device';
import { recordDive } from './divelist';
import { createEvent, isGaschange } from './event';
import { addConstraint, addFilterPreset, makeFilterPreset, setFulltext } from './filterpreset';
import { DiveMode } from './gas';
import {
  Cylinder,
  Dive,
  DiveComputer,
  DiveEvent,
  DiveTrip,
  SampleEvent,
  state as core,
  WeightSystem,
  type DiveLog,
  type DiveSite,
  type FilterPreset,
  type Picture,
} from './model';
import { addPicture } from './picture';
import { MAX_SENSORS, NO_SENSOR, SampleTable } from './samples';
import { trimspace } from './subsurface-string';
import { emptyTm } from './time';
import { addDiveToTrip, putTrip } from './trip';
import { hasLocation, type Location } from './units';

export { trimspace };

// --- Samples ---------------------------------------------------------------------

/** The fields of a sample: the index of each column in SampleTable.all. */
export enum SampleField {
  TIME,
  STOPTIME,
  NDL,
  TTS,
  RBT,
  DEPTH,
  STOPDEPTH,
  TEMPERATURE,
  SETPOINT,
  BEARING,
  CNS,
  HEARTBEAT,
  SAC,
  IN_DECO,
  MANUALLY_ENTERED,
  /** The first of MAX_SENSORS */
  PRESSURE,
  /** The first of MAX_SENSORS */
  SENSOR = PRESSURE + MAX_SENSORS,
  /** The first of MAX_O2_SENSORS + 1 */
  O2SENSOR = SENSOR + MAX_SENSORS,
}

const SAMPLE_DEFAULTS = Int32Array.from(new SampleTable().all, (column) => column.initial);

/**
 * The sample that is being read. Samples take over what the one before them had, so its values
 * stay here from one to the next, and only the fields of this dive computer that are in use are
 * written to their columns.
 */
export class SampleWriter {
  private readonly values = SAMPLE_DEFAULTS.slice();
  private readonly inUse = new Uint8Array(SAMPLE_DEFAULTS.length);
  private fields: number[] = [];
  private samples: SampleTable | null = null;
  private index = -1;

  get(field: number): number {
    return this.values[field];
  }

  set(field: number, value: number): void {
    this.values[field] = value;
    if (this.inUse[field] === 0 && value !== SAMPLE_DEFAULTS[field]) {
      this.inUse[field] = 1;
      this.fields.push(field);
    }
  }

  /** add_sample_pressure(): a sensor keeps its slot from sample to sample. */
  addPressure(sensor: number, mbar: number): void {
    if (!mbar) return;
    const { values } = this;
    for (let slot = 0; slot < MAX_SENSORS; slot += 1) {
      if (values[SampleField.SENSOR + slot] === sensor) {
        this.set(SampleField.PRESSURE + slot, mbar);
        return;
      }
    }
    for (let slot = 0; slot < MAX_SENSORS; slot += 1) {
      if (!values[SampleField.PRESSURE + slot]) {
        this.set(SampleField.SENSOR + slot, sensor);
        this.set(SampleField.PRESSURE + slot, mbar);
        return;
      }
    }
  }

  /** Adds a sample. The sensors are those of the first two slots, if it is the first one. */
  start(samples: SampleTable, sensor0: number, sensor1: number): void {
    const last = samples.length - 1;
    if (samples !== this.samples || last !== this.index || last < 0) {
      this.samples = samples;
      this.values.set(SAMPLE_DEFAULTS);
      this.inUse.fill(0);
      this.fields = [];
      for (let field = 0; last >= 0 && field < SAMPLE_DEFAULTS.length; field += 1) {
        this.set(field, samples.all[field].get(last));
      }
    }
    if (last < 0) {
      this.set(SampleField.SENSOR, sensor0);
      this.set(SampleField.SENSOR + 1, sensor1);
    } else {
      // No pressure does not mean the same as before, but that it is to be interpolated.
      this.values[SampleField.PRESSURE] = 0;
      this.values[SampleField.PRESSURE + 1] = 0;
    }
    this.index = last + 1;
    samples.length = last + 2;
  }

  end(): void {
    const { samples, index, fields, values } = this;
    if (samples === null) return;
    for (let i = 0; i < fields.length; i += 1) {
      const field = fields[i];
      samples.all[field].set(index, values[field]);
    }
  }
}

// --- The state -------------------------------------------------------------------------

const noPicture = (): Picture => ({ filename: '', offset: 0, location: { lat: 0, lon: 0 } });
const noDevice = () => ({ model: '', nickname: '', serialNr: '' });
const noFingerprint = () => ({ model: 0, serial: 0, fdeviceid: 0, fdiveid: 0, data: '' });
const noConstraint = () => ({
  type: '',
  stringMode: '',
  rangeMode: '',
  negate: false,
  data: '',
});

/** `struct parser_state` */
export class ParserState {
  curSettings = { dc: noDevice(), fingerprint: noFingerprint() };
  curDc: DiveComputer | null = null;
  curDive: Dive | null = null;
  curDiveSite: DiveSite | null = null;
  curLocation: Location = { lat: 0, lon: 0 };
  curTrip: DiveTrip | null = null;
  /** Meant only between sampleStart() and sampleEnd(), which is when `inSample`. */
  readonly sample = new SampleWriter();
  inSample = false;
  curPicture = noPicture();
  curFilter: FilterPreset | null = null;
  fulltext = '';
  fulltextStringMode = '';
  filterConstraint = noConstraint();
  taxonomyCategory = 0;
  taxonomyOrigin = 0;
  inSettings = false;
  inUserid = false;
  inFulltext = false;
  inFilterConstraint = false;
  curTm = emptyTm();
  lastcylinderindex = 0;
  nextO2Sensor = 0;
  o2pressureSensor = 0;
  curExtraData = { key: '', value: '' };
  curTankSensorMapping = { sensorId: 0, cylinderIndex: 0 };
  eventActive = false;
  /** The gas index is one too big, 0 for none. */
  curEvent = new DiveEvent();

  constructor(
    readonly log: DiveLog,
    /** The global table, whatever log is read. */
    readonly fingerprints = core.fingerprints,
  ) {}
}

/** Without a dive computer of its own, what is read belongs to the one every dive has. */
export const getDc = (state: ParserState): DiveComputer => state.curDc ?? state.curDive!.dcs[0];

// --- Settings ----------------------------------------------------------------------------

export function settingsStart(state: ParserState): void {
  state.inSettings = true;
}

export function settingsEnd(state: ParserState): void {
  state.inSettings = false;
}

export function fingerprintSettingsStart(state: ParserState): void {
  state.curSettings.fingerprint = noFingerprint();
}

export function fingerprintSettingsEnd(state: ParserState): void {
  const { model, serial, data, fdeviceid, fdiveid } = state.curSettings.fingerprint;
  createFingerprintNodeFromHex(state.fingerprints, model, serial, data, fdeviceid, fdiveid);
}

export function dcSettingsStart(state: ParserState): void {
  state.curSettings.dc = noDevice();
}

export function dcSettingsEnd(state: ParserState): void {
  const { model, serialNr, nickname } = state.curSettings.dc;
  createDeviceNode(state.log.devices, model, serialNr, nickname);
  state.curSettings.dc = noDevice();
}

// --- Dive sites ----------------------------------------------------------------------------

export function diveSiteStart(state: ParserState): void {
  if (state.curDiveSite) return;
  state.taxonomyCategory = -1;
  state.taxonomyOrigin = -1;
  state.curDiveSite = makeDiveSite();
}

export function diveSiteEnd(state: ParserState): void {
  if (!state.curDiveSite) return;
  mergeSite(allocOrGet(state.log.sites, state.curDiveSite.uuid), state.curDiveSite);
  state.curDiveSite = null;
}

/** For the files that name the site of a dive in the dive itself. */
export function addDiveSite(nameIn: string, dive: Dive, state: ParserState): void {
  const name = trimspace(nameIn);
  if (!name) return;
  const { sites } = state.log;
  const site = dive.diveSite ?? getByName(sites, name);
  if (!site) {
    addDiveToSite(createSite(sites, name), dive);
  } else if (!site.name) {
    site.name = name;
  } else if (site.name !== name) {
    // Another name is another site. This one was found by its coordinates, which two sites can
    // have in common.
    const exactMatch = getByGpsAndName(sites, name, site.location);
    const target = exactMatch ?? createSite(sites, name);
    unregisterDiveFromDiveSite(dive);
    addDiveToSite(target, dive);
    if (!exactMatch) {
      target.location = hasLocation(state.curLocation) ? state.curLocation : site.location;
      target.notes += `\nadditional name for site: ${site.name}\n`;
    }
  } else if (dive.diveSite !== site) {
    unregisterDiveFromDiveSite(dive);
    addDiveToSite(site, dive);
  }
}

// --- Filter presets ------------------------------------------------------------------------

export function filterPresetStart(state: ParserState): void {
  state.curFilter ??= makeFilterPreset();
}

export function filterPresetEnd(state: ParserState): void {
  if (state.curFilter) addFilterPreset(state.log.filterPresets, state.curFilter);
  state.curFilter = null;
}

export function fulltextStart(state: ParserState): void {
  if (state.curFilter) state.inFulltext = true;
}

export function fulltextEnd(state: ParserState): void {
  if (!state.inFulltext) return;
  setFulltext(state.curFilter!, state.fulltext, state.fulltextStringMode);
  state.fulltext = '';
  state.fulltextStringMode = '';
  state.inFulltext = false;
}

export function filterConstraintStart(state: ParserState): void {
  if (state.curFilter) state.inFilterConstraint = true;
}

export function filterConstraintEnd(state: ParserState): void {
  if (!state.inFilterConstraint) return;
  const { type, stringMode, rangeMode, negate, data } = state.filterConstraint;
  addConstraint(state.curFilter!, type, stringMode, rangeMode, negate, data);
  state.filterConstraint = noConstraint();
  state.inFilterConstraint = false;
}

// --- Dives and trips -------------------------------------------------------------------------

/**
 * Whether there is anything to the dive. There can be one without the file having any, since
 * some have the dive's data outside an element of its own.
 */
export const isDive = ({ curDive: dive }: ParserState): boolean =>
  dive !== null && (dive.diveSite !== null || dive.when !== 0 || dive.dcs[0].samples.length > 0);

/** A dive can come inside another: the levels do not count. */
export function diveStart(state: ParserState): void {
  if (state.curDive) return;
  state.curDive = new Dive();
  state.lastcylinderindex = 0;
  state.curTm = emptyTm();
  state.o2pressureSensor = 1;
}

export function diveEnd(state: ParserState): void {
  const dive = state.curDive;
  if (!dive) return;
  if (isDive(state)) {
    for (const dc of dive.dcs) dc.samples.trim();
    if (state.curTrip) addDiveToTrip(state.curTrip, dive);
    recordDive(state.log.dives, dive);
  }
  state.curDive = null;
  state.curDc = null;
  state.curLocation = { lat: 0, lon: 0 };
}

export function tripStart(state: ParserState): void {
  if (state.curTrip) return;
  diveEnd(state);
  state.curTrip = new DiveTrip();
  state.curTm = emptyTm();
}

export function tripEnd(state: ParserState): void {
  if (!state.curTrip) return;
  putTrip(state.log.trips, state.curTrip);
  state.curTrip = null;
}

export function pictureEnd(state: ParserState): void {
  addPicture(state.curDive!.pictures, state.curPicture);
  state.curPicture = noPicture();
}

export function cylinderStart(state: ParserState): Cylinder {
  const cylinder = new Cylinder();
  state.curDive!.cylinders.push(cylinder);
  return cylinder;
}

export function wsStart(state: ParserState): void {
  state.curDive!.weightsystems.push(new WeightSystem());
}

/** The dive computer every dive has is taken first, if nothing is in it yet. */
export function divecomputerStart(state: ParserState): void {
  const { dcs } = state.curDive!;
  let dc = dcs[dcs.length - 1];
  if (dc.samples.length || dc.model || dc.when) {
    dc = new DiveComputer();
    dcs.push(dc);
  }
  state.curDc = dc;
  state.lastcylinderindex = 0;
}

export function divecomputerEnd(state: ParserState): void {
  if (state.curDc && !state.curDc.when) state.curDc.when = state.curDive!.when;
  state.curDc = null;
}

export function useridStart(state: ParserState): void {
  state.inUserid = true;
}

export function useridStop(state: ParserState): void {
  state.inUserid = false;
}

// --- In a dive computer ------------------------------------------------------------------------

export function extraDataStart(state: ParserState): void {
  state.curExtraData = { key: '', value: '' };
}

export function extraDataEnd(state: ParserState): void {
  const { key, value } = state.curExtraData;
  if (key && value) addExtraData(getDc(state), key, value);
}

export function tankSensorMappingStart(state: ParserState): void {
  state.curTankSensorMapping = { sensorId: 0, cylinderIndex: 0 };
}

export function tankSensorMappingEnd(state: ParserState): void {
  getDc(state).tankSensorMappings.push({ ...state.curTankSensorMapping });
}

/**
 * The sensors of the first sample are the first two cylinders or, with an oxygen cylinder, that
 * one in the second slot and the other in the first.
 */
export function sampleStart(state: ParserState): void {
  const existing = (nr: number): number =>
    state.curDive && nr < state.curDive.cylinders.length ? nr : NO_SENSOR;
  const sensor = state.o2pressureSensor;
  state.sample.start(getDc(state).samples, existing(sensor ? 0 : 1), existing(sensor));
  state.inSample = true;
  state.nextO2Sensor = 0;
}

export function sampleEnd(state: ParserState): void {
  if (!state.curDive) return;
  state.sample.end();
  state.inSample = false;
}

export function eventStart(state: ParserState): void {
  state.curEvent = new DiveEvent();
  state.eventActive = true;
}

/** What DivingLog and some of our own old files have as an event, and is a picture. */
const EVENT_TYPE_PICTURE = 123;

export function eventEnd(state: ParserState): void {
  const dc = getDc(state);
  const cur = state.curEvent;
  state.eventActive = false;
  if (cur.type === EVENT_TYPE_PICTURE) {
    addPicture(state.curDive!.pictures, { ...noPicture(), filename: cur.name, offset: cur.time });
    return;
  }
  // Gas changes once had no type.
  if (cur.type === 0 && cur.name === 'gaschange') {
    cur.type = cur.value >> 16 > 0 ? SampleEvent.GASCHANGE2 : SampleEvent.GASCHANGE;
  }
  const ev = createEvent(cur.time, cur.type, cur.flags, cur.value, cur.name);

  // Older logs marked a CCR dive by a change of the setpoint at the start.
  if (ev.time === 0 && ev.type === SampleEvent.PO2 && ev.value && dc.divemode === DiveMode.OC) {
    dc.divemode = DiveMode.CCR;
  }
  if (isGaschange(ev)) {
    ev.gasIndex = cur.gasIndex - 1;
    if (cur.gasMix.o2 || cur.gasMix.he) ev.gasMix = cur.gasMix;
  }
  addEventToDc(dc, ev);
}

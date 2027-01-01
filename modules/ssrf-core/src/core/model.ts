// AI-generated (Claude)
// The logbook in memory: core/{dive,divecomputer,event,equipment,divesite,trip,picture,tag,
// device,divelog}.h as plain classes. What the C++ structs do as methods are functions of
// the file named after the C++ one (dive.ts, equipment.ts, ...), the object first.
//
// Quantities are integers in the unit the comment gives. 0 means "not known" unless it
// says otherwise, as in the core.

import { DiveMode, GASMIX_AIR, type GasMix } from './gas';
import { SampleTable } from './samples';
import type { Location } from './units';

// --- Ids ---------------------------------------------------------------------

let maxId = 83529;

/** `dive_getUniqID()`: for dives and trips. Lasts as long as the process. */
export function diveGetUniqId(): number {
  maxId += 3;
  return maxId;
}

// --- Events --------------------------------------------------------------------

/** libdivecomputer's parser_sample_event_t. The file format has these numbers. */
export enum SampleEvent {
  NONE,
  DECOSTOP,
  RBT,
  ASCENT,
  CEILING,
  WORKLOAD,
  TRANSMITTER,
  VIOLATION,
  BOOKMARK,
  SURFACE,
  SAFETYSTOP,
  GASCHANGE,
  SAFETYSTOP_VOLUNTARY,
  SAFETYSTOP_MANDATORY,
  DEEPSTOP,
  CEILING_SAFETYSTOP,
  FLOOR,
  DIVETIME,
  MAXDEPTH,
  OLF,
  PO2,
  AIRTIME,
  RGBM,
  HEADING,
  TISSUELEVEL,
  GASCHANGE2,
  STRING,
}

export const SAMPLE_FLAGS_BEGIN = 1;
export const SAMPLE_FLAGS_END = 2;
export const SAMPLE_FLAGS_SEVERITY_SHIFT = 2;
export const SAMPLE_FLAGS_SEVERITY_MASK = 7 << 2;
export const SAMPLE_FLAGS_TYPE_SHIFT = 5;
export const SAMPLE_FLAGS_TYPE_MASK = 7 << 5;

/**
 * C++ keeps `divemode` and `gas` in a union. Here both are there, and each is meant only for
 * events of its kind (isGaschange, isDivemodechange in event.ts).
 */
export class DiveEvent {
  /** s */
  time = 0;
  type: number = SampleEvent.NONE;
  flags = 0;
  value = 0;
  divemode: DiveMode = DiveMode.OC;
  /** Of a gas switch. The index is that of the cylinder, -1 for none. */
  gasIndex = -1;
  gasMix: GasMix = GASMIX_AIR;
  hidden = false;
  name = '';
}

// --- Dive computers --------------------------------------------------------------

/** INT_MAX */
export const TIMEZONE_OFFSET_INVALID = 2147483647;
/** mm: only below 75 cm is it really diving. */
export const SURFACE_THRESHOLD = 750;
export const STRING_KEY_TIMEZONE_OFFSET = 'Time offset from UTC [s]';

export type ExtraData = { key: string; value: string };
export type TankSensorMapping = { sensorId: number; cylinderIndex: number };

export class DiveComputer {
  /** s since 1970, in the dive's local time taken as UTC */
  when = 0;
  /** s */
  duration = 0;
  surfacetime = 0;
  lastManualTime = 0;
  /** mm */
  maxdepth = 0;
  meandepth = 0;
  /** mK */
  airtemp = 0;
  watertemp = 0;
  /** mbar */
  surfacePressure = 0;
  divemode: DiveMode = DiveMode.OC;
  noO2sensors = 0;
  /** g per 10 l */
  salinity = 0;
  /** s east of UTC */
  timezoneOffset = TIMEZONE_OFFSET_INVALID;
  model = '';
  serial = '';
  fwVersion = '';
  /** uint32 */
  deviceid = 0;
  diveid = 0;
  samples = new SampleTable();
  /** By time. */
  events: DiveEvent[] = [];
  extraData: ExtraData[] = [];
  tankSensorMappings: TankSensorMapping[] = [];
}

// --- Equipment -------------------------------------------------------------------

export enum CylinderUse {
  OC_GAS,
  DILUENT,
  OXYGEN,
  NOT_USED,
  TRAVEL_OC,
}
export const NUM_GAS_USE = 5;

export class Cylinder {
  /** ml */
  size = 0;
  /** mbar */
  workingpressure = 0;
  /** "LP85", "AL80", or whatever */
  description = '';
  gasmix: GasMix = GASMIX_AIR;
  /** mbar. `start` and `end` are the user's, the others what the samples say. */
  start = 0;
  end = 0;
  sampleStart = 0;
  sampleEnd = 0;
  /** mm */
  depth = 0;
  manuallyAdded = false;
  startPressureIsExplicit = false;
  /** ml */
  gasUsed = 0;
  decoGasUsed = 0;
  cylinderUse: CylinderUse = CylinderUse.OC_GAS;
  bestmixO2 = false;
  bestmixHe = false;
}

export class WeightSystem {
  constructor(
    /** g */
    public weight = 0,
    /** "integrated", "belt", "ankle" */
    public description = '',
    /** The weight came with the type. */
    public autoFilled = false,
  ) {}
}

// --- Dives ---------------------------------------------------------------------

export type Picture = {
  filename: string;
  /** s since the start of the dive */
  offset: number;
  location: Location;
};

/** Tags are their names, sorted and without duplicates (tag.ts). */
export type TagList = string[];

/** One dive, of one or more computers. */
export class Dive {
  divetrip: DiveTrip | null = null;
  /** s since 1970, in the dive's local time taken as UTC */
  when = 0;
  diveSite: DiveSite | null = null;
  notes = '';
  diveguide = '';
  buddy = '';
  suit = '';
  cylinders: Cylinder[] = [];
  weightsystems: WeightSystem[] = [];
  number = 0;
  rating = 0;
  /** 0 to 5 */
  wavesize = 0;
  current = 0;
  visibility = 0;
  surge = 0;
  chill = 0;
  /** ml per minute */
  sac = 0;
  otu = 0;
  /** percent */
  cns = 0;
  maxcns = 0;
  /** mK */
  mintemp = 0;
  maxtemp = 0;
  watertemp = 0;
  airtemp = 0;
  /** mm */
  maxdepth = 0;
  meandepth = 0;
  /** mbar */
  surfacePressure = 0;
  /** s */
  duration = 0;
  /** g per 10 l */
  salinity = 0;
  /** What the user says it is, which wins. */
  userSalinity = 0;
  tags: TagList = [];
  /** Never empty. The first is the primary one. */
  dcs: DiveComputer[] = [new DiveComputer()];
  id = diveGetUniqId();
  pictures: Picture[] = [];
  /** Do not group this dive into a trip by itself. */
  notrip = false;
  selected = false;
  hiddenByFilter = false;
  invalid = false;
}

export class DiveTrip {
  location = '';
  notes = '';
  /** By the order of the dive list. */
  dives: Dive[] = [];
  id = diveGetUniqId();
  saved = false;
  autogen = false;
  selected = false;
}

export enum TaxonomyCategory {
  NONE,
  OCEAN,
  COUNTRY,
  ADMIN_L1,
  ADMIN_L2,
  LOCALNAME,
  ADMIN_L3,
}

export enum TaxonomyOrigin {
  GEOCODED,
  GEOPARSED,
  GEOMANUAL,
  GEOCOPIED,
}

export type Taxonomy = { category: TaxonomyCategory; value: string; origin: TaxonomyOrigin };

export class DiveSite {
  /** uint32 */
  uuid = 0;
  name = '';
  dives: Dive[] = [];
  location: Location = { lat: 0, lon: 0 };
  description = '';
  notes = '';
  taxonomy: Taxonomy[] = [];
}

// --- The log --------------------------------------------------------------------

export type Device = {
  model: string;
  serialNumber: string;
  nickName: string;
  /** The string hash of the serial number. */
  deviceId: number;
};

export type FingerprintRecord = {
  /** The string hash of the model, and libdivecomputer's serial number. */
  model: number;
  serial: number;
  rawData: Uint8Array;
  deviceId: number;
  diveId: number;
};

/** A filter preset of the desktop. Nothing here uses one; they survive a round trip. */
export type FilterPreset = {
  name: string;
  fulltext: string;
  fulltextMode: string;
  constraints: FilterConstraint[];
};

/** The attributes of the constraint as the writer puts them, in filterpreset.ts. */
export type FilterConstraint = {
  type: string;
  stringMode: string;
  rangeMode: string;
  negate: boolean;
  data: string;
};

export class DiveLog {
  /** By compDives. */
  dives: Dive[] = [];
  /** By compTrips. */
  trips: DiveTrip[] = [];
  /** By uuid. */
  sites: DiveSite[] = [];
  devices: Device[] = [];
  filterPresets: FilterPreset[] = [];
  autogroup = false;
}

// --- What the process holds ----------------------------------------------------------

/**
 * The core's globals. `state.log` is the logbook of the app, `divelog` in C++. Replaced as a
 * whole by a load, so read it when needed and do not keep it.
 */
export const state = {
  log: new DiveLog(),
  /** Written into the file, but of no one log: a download adds to it. By model and serial. */
  fingerprints: [] as FingerprintRecord[],
};

// AI-generated (Claude)
// A dive and what belongs to it, as read and as edited. The enumerations mirror the core's.

/** `divemode_t` in core/divemode.h. */
export enum DiveMode {
  OC = 0,
  CCR = 1,
  PSCR = 2,
  Freedive = 3,
}

/** `cylinderuse` in core/equipment.h. */
export enum CylinderUse {
  OcGas = 0,
  Diluent = 1,
  Oxygen = 2,
  NotUsed = 3,
}

/** `event_severity` in core/event.h. */
export enum EventSeverity {
  None = 0,
  Info = 1,
  Warn = 2,
  Alarm = 3,
}

/** `taxonomy_category` in core/taxonomy.h. */
export enum TaxonomyCategory {
  None = 0,
  Ocean = 1,
  Country = 2,
  AdminL1 = 3,
  AdminL2 = 4,
  LocalName = 5,
  AdminL3 = 6,
}

export type GasMix = {
  o2Permille: number;
  hePermille: number;
  /** o2Permille with the "0 means air" sentinel already resolved. */
  o2EffectivePermille: number;
  heEffectivePermille: number;
};

/**
 * One row of the dive list.
 *
 * `id` is the core's runtime handle for the dive. It is stable for as long as
 * the log stays loaded, but it is NOT persisted: after `loadFromXML` the ids
 * are different, so never store one across a load.
 */
export type DiveSummary = {
  /** All linked photos and videos, including unavailable references. */
  mediaCount: number;
  id: number;
  number: number;
  /** Unix timestamp in seconds, UTC. */
  when: number;
  durationSec: number;
  maxDepthMm: number;
  meanDepthMm: number;
  waterTempMkelvin: number;
  rating: number;
  visibility: number;
  siteUuid: number;
  siteName: string;
  /** The trip the dive is in, 0 for none. Process-local, like a dive id. */
  tripId: number;
  tripLocation: string;
  buddy: string;
  diveguide: string;
  suit: string;
  tags: string[];
  divemode: DiveMode;
  dcModel: string;
  /** Has a dive computer the planner made: it was planned, not dived. */
  planned: boolean;
  invalid: boolean;
  /**
   * The descriptions of the dive's cylinders, in order, with the unnamed ones
   * left out. On the summary rather than only on `Dive` because it is the
   * autocomplete corpus for the cylinder editor: the core has no cylinder
   * table, so the dive list is the only record of the tanks a diver uses.
   */
  cylinderDescriptions: string[];
  /** The same, for the weight editor: `weightsystem_t::description`. */
  weightDescriptions: string[];
};

export type Cylinder = {
  description: string;
  sizeMl: number;
  workingPressureMbar: number;
  gasmix: GasMix;
  startMbar: number;
  endMbar: number;
  sampleStartMbar: number;
  sampleEndMbar: number;
  depthMm: number;
  manuallyAdded: boolean;
  gasUsedMl: number;
  decoGasUsedMl: number;
  use: CylinderUse;
  bestmixO2: boolean;
  bestmixHe: boolean;
  /**
   * `dive::is_cylinder_used(index)`: the samples or the gas-switch events refer
   * to this cylinder. Such a cylinder cannot be removed - the events would be
   * left pointing at a gas that is no longer there.
   */
  used: boolean;
};

export type WeightSystem = {
  description: string;
  weightGrams: number;
  autoFilled: boolean;
};

export type DiveEvent = {
  timeSec: number;
  type: number;
  flags: number;
  value: number;
  name: string;
  hidden: boolean;
  severity: EventSeverity;
  /** Gas-switch events only. -1 means "unknown, match by gasmix". */
  gasIndex?: number;
  /** Gas-switch events only. */
  gasmix?: GasMix;
  /** Divemode-change events only. */
  divemode?: DiveMode;
};

export type DiveComputer = {
  model: string;
  serial: string;
  fwVersion: string;
  deviceId: number;
  diveId: number;
  when: number;
  durationSec: number;
  surfaceTimeSec: number;
  maxDepthMm: number;
  meanDepthMm: number;
  airTempMkelvin: number;
  waterTempMkelvin: number;
  surfacePressureMbar: number;
  divemode: DiveMode;
  noO2sensors: number;
  salinity: number;
  /**
   * Seconds east of UTC the computer reported. `TIMEZONE_OFFSET_INVALID`
   * (2147483647, the core's INT_MAX - see subsurface/core/divecomputer.h:23)
   * when it reported none, which is the common case. That value is a sentinel
   * and not an offset: adding it to a timestamp moves the dive 68 years on.
   */
  timezoneOffset: number;
  /** Samples themselves come from `getProfile`, not from here. */
  sampleCount: number;
  events: DiveEvent[];
  extraData: { key: string; value: string }[];
};

export type DivePicture = { filename: string; offsetSec: number };

export type Dive = DiveSummary & {
  pictures?: DivePicture[];
  notes: string;
  wavesize: number;
  current: number;
  surge: number;
  chill: number;
  sac: number;
  otu: number;
  cns: number;
  maxcns: number;
  salinity: number;
  userSalinity: number;
  minTempMkelvin: number;
  maxTempMkelvin: number;
  airTempMkelvin: number;
  surfacePressureMbar: number;
  totalWeightGrams: number;
  notrip: boolean;
  cylinders: Cylinder[];
  weightsystems: WeightSystem[];
  dcs: DiveComputer[];
};

export type TaxonomyEntry = {
  category: TaxonomyCategory;
  value: string;
  origin: number;
};

export type DiveSite = {
  uuid: number;
  name: string;
  latUdeg: number;
  lonUdeg: number;
  hasGps: boolean;
  description: string;
  notes: string;
  diveCount: number;
  taxonomy: TaxonomyEntry[];
};

export type DiveSiteInput = {
  /** Omit to create a new site; pass an existing uuid to update one. */
  uuid?: number;
  name?: string;
  latUdeg?: number;
  lonUdeg?: number;
  description?: string;
  notes?: string;
};

/**
 * One entry of `DivePatch.cylinders`. Only the keys present are written, so a
 * patch that changes a start pressure need not restate the gas mix.
 *
 * `sourceIndex` names the cylinder in the dive's *current* list that this entry
 * carries forward; an entry without one is a new cylinder. The array is the
 * whole resulting list, so a cylinder simply left out of it is removed - which
 * the bindings refuse for a cylinder the samples or gas-switch events still use
 * (`dive::is_cylinder_used`). Entries must stay in source order, with the new
 * ones last.
 */
export type CylinderPatch = {
  sourceIndex?: number;
  description?: string;
  sizeMl?: number;
  workingPressureMbar?: number;
  /** Raw permille, sentinel included: 0 with `hePermille` 0 means air. */
  o2Permille?: number;
  hePermille?: number;
  startMbar?: number;
  endMbar?: number;
  use?: CylinderUse;
};

/**
 * One entry of `DivePatch.weightsystems`, on the same terms as `CylinderPatch`:
 * only the keys present are written, `sourceIndex` names the weightsystem in
 * the dive's *current* list that this entry carries forward, an entry without
 * one is new, and the array is the whole resulting list so anything left out is
 * removed. Entries must stay in source order, with the new ones last.
 *
 * Unlike a cylinder, a weightsystem is never referred to from elsewhere in the
 * dive, so any of them can be removed.
 */
export type WeightSystemPatch = {
  sourceIndex?: number;
  description?: string;
  weightGrams?: number;
};

export type DivePatch = {
  media?: { remove?: string; add: DivePicture[] };
  notes?: string;
  buddy?: string;
  diveguide?: string;
  suit?: string;
  rating?: number;
  visibility?: number;
  number?: number;
  invalid?: boolean;
  /** Replaces the whole tag list. */
  tags?: string[];
  /** 0 detaches the dive from its site. */
  siteUuid?: number;
  /**
   * The dive's whole cylinder list after the edit. Applying it recomputes the
   * derived `sac`, `otu` and `cns`, because those follow from the cylinders.
   */
  cylinders?: CylinderPatch[];
  /** The dive's whole weightsystem list after the edit. */
  weightsystems?: WeightSystemPatch[];
  /**
   * Unix seconds, like `DiveSummary.when`. Moves the dive in the list; it keeps
   * its trip and its number, as in the core.
   */
  when?: number;
  /** 0 clears it, unless a dive computer reported one, which then shows again. */
  airTempMkelvin?: number;
  waterTempMkelvin?: number;
  /**
   * These three are for a manually added dive only, and refused on any other,
   * whose figures come from its samples. Any of them redraws the profile. A new
   * depth or duration without `meanDepthMm` drops the average for a new one.
   */
  durationSec?: number;
  maxDepthMm?: number;
  /** Less than the maximum depth; 0 for no particular average. */
  meanDepthMm?: number;
};

/** One dive's part of `updateDives`. */
export type DiveEdit = {
  id: number;
  patch: DivePatch;
  /** The dive as the edit was made up on, from `listDives`. */
  before?: DiveSummary;
};

/** `addDive`: a dive by its figures, plus whatever else the diver filled in. */
export type NewDiveInput = Omit<DivePatch, 'invalid'> & {
  when: number;
  durationSec: number;
  maxDepthMm: number;
};

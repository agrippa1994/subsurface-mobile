// AI-generated (Claude)
// Port of bindings/marshal.cpp: the core's objects as the app gets them. Read-only: nothing
// here changes the log, and nothing it returns is part of it.
//
// Units are the core's own integer units. No formatting and no conversion, so that the same
// numbers can be rendered metric or imperial. The keys are documented in API.md.

import type {
  Cylinder as CylinderJson,
  Dive as DiveJson,
  DiveComputer as DiveComputerJson,
  DiveEvent as DiveEventJson,
  DiveSite as DiveSiteJson,
  DiveSummary,
  GasMix as GasMixJson,
  PlotEntry,
  PlotInfo as PlotInfoJson,
  Stats as StatsJson,
  Trip,
} from '../../SsrfCore.types';
import { isCylinderUsed, isPlanned, totalWeight } from '../dive';
import { hasGpsLocation } from '../divesite';
import { getSeverity, isDivemodechange, isGaschange } from '../event';
import { fail } from '../errors';
import { DiveMode, getHe, getO2, type GasMix } from '../gas';
import type { Cylinder, Dive, DiveComputer, DiveEvent, DiveSite, DiveTrip } from '../model';
import {
  IMPERIAL_UNITS,
  LengthUnit,
  PressureUnit,
  SI_UNITS,
  TemperatureUnit,
  VolumeUnit,
  WeightUnit,
  type Units,
} from '../prefs';
import type { PlotInfo } from '../profile';
import { date } from '../trip';

// 0/0 means air, and the core resolves that through getO2(). Resolved here too, for the UI
// never to have to know, next to the values as they are.
const gasmixToJson = (mix: GasMix): GasMixJson => ({
  o2Permille: mix.o2,
  hePermille: mix.he,
  o2EffectivePermille: getO2(mix),
  heEffectivePermille: getHe(mix),
});

// `used` belongs to the dive rather than to the cylinder, but the editor needs it per row: it
// decides whether a cylinder may be removed at all (applyCylinders in dive-edit.ts).
const cylinderToJson = (cyl: Cylinder, used: boolean): CylinderJson => ({
  used,
  description: cyl.description,
  sizeMl: cyl.size,
  workingPressureMbar: cyl.workingpressure,
  gasmix: gasmixToJson(cyl.gasmix),
  startMbar: cyl.start,
  endMbar: cyl.end,
  sampleStartMbar: cyl.sampleStart,
  sampleEndMbar: cyl.sampleEnd,
  depthMm: cyl.depth,
  manuallyAdded: cyl.manuallyAdded,
  gasUsedMl: cyl.gasUsed,
  decoGasUsedMl: cyl.decoGasUsed,
  use: cyl.cylinderUse as number,
  bestmixO2: cyl.bestmixO2,
  bestmixHe: cyl.bestmixHe,
});

/** One cylinder that belongs to no dive yet. */
export const newCylinderToJson = (cyl: Cylinder): CylinderJson => cylinderToJson(cyl, false);

const eventToJson = (ev: DiveEvent): DiveEventJson => ({
  timeSec: ev.time,
  type: ev.type,
  flags: ev.flags,
  value: ev.value,
  name: ev.name,
  hidden: ev.hidden,
  severity: getSeverity(ev) as number,
  ...(isGaschange(ev)
    ? { gasIndex: ev.gasIndex, gasmix: gasmixToJson(ev.gasMix) }
    : isDivemodechange(ev)
      ? { divemode: ev.divemode as number }
      : {}),
});

const divecomputerToJson = (dc: DiveComputer): DiveComputerJson => ({
  model: dc.model,
  serial: dc.serial,
  fwVersion: dc.fwVersion,
  deviceId: dc.deviceid,
  diveId: dc.diveid,
  when: dc.when,
  durationSec: dc.duration,
  surfaceTimeSec: dc.surfacetime,
  maxDepthMm: dc.maxdepth,
  meanDepthMm: dc.meandepth,
  airTempMkelvin: dc.airtemp,
  waterTempMkelvin: dc.watertemp,
  surfacePressureMbar: dc.surfacePressure,
  divemode: dc.divemode as number,
  noO2sensors: dc.noO2sensors,
  salinity: dc.salinity,
  timezoneOffset: dc.timezoneOffset,
  sampleCount: dc.samples.length,
  events: dc.events.map(eventToJson),
  extraData: dc.extraData.map(({ key, value }) => ({ key, value })),
});

const descriptions = (gear: readonly { description: string }[]): string[] => {
  const out: string[] = [];
  for (const { description } of gear) if (description) out.push(description);
  return out;
};

/** A row of the dive list: no cylinders, no samples, no events. */
export function diveSummaryToJson(d: Dive): DiveSummary {
  const dc = d.dcs[0];
  return {
    suit: d.suit,
    mediaCount: d.pictures.length,
    // The gear the editors complete from: the dives are the only record of what this diver
    // owns, and their list is what the app keeps.
    cylinderDescriptions: descriptions(d.cylinders),
    weightDescriptions: descriptions(d.weightsystems),
    id: d.id,
    number: d.number,
    when: d.when,
    durationSec: d.duration,
    maxDepthMm: d.maxdepth,
    meanDepthMm: d.meandepth,
    waterTempMkelvin: d.watertemp,
    rating: d.rating,
    visibility: d.visibility,
    siteUuid: d.diveSite ? d.diveSite.uuid : 0,
    siteName: d.diveSite ? d.diveSite.name : '',
    tripId: d.divetrip ? d.divetrip.id : 0,
    tripLocation: d.divetrip ? d.divetrip.location : '',
    buddy: d.buddy,
    diveguide: d.diveguide,
    tags: [...d.tags],
    divemode: (dc ? dc.divemode : DiveMode.OC) as number,
    dcModel: dc ? dc.model : '',
    planned: isPlanned(d),
    invalid: d.invalid,
  };
}

/** A trip's own fields and the span of its dives, which are in the order of the dive list. */
export const tripToJson = (trip: DiveTrip): Trip => ({
  id: trip.id,
  location: trip.location,
  notes: trip.notes,
  diveCount: trip.dives.length,
  when: date(trip),
  lastDiveWhen: trip.dives.length ? trip.dives[trip.dives.length - 1].when : 0,
});

/** Everything about one dive but the samples, which getProfile gives. */
export const diveToJson = (d: Dive): DiveJson => ({
  ...diveSummaryToJson(d),
  notes: d.notes,
  pictures: d.pictures.map(({ filename, offset }) => ({ filename, offsetSec: offset })),
  wavesize: d.wavesize,
  current: d.current,
  surge: d.surge,
  chill: d.chill,
  sac: d.sac,
  otu: d.otu,
  cns: d.cns,
  maxcns: d.maxcns,
  salinity: d.salinity,
  userSalinity: d.userSalinity,
  minTempMkelvin: d.mintemp,
  maxTempMkelvin: d.maxtemp,
  airTempMkelvin: d.airtemp,
  surfacePressureMbar: d.surfacePressure,
  totalWeightGrams: totalWeight(d),
  notrip: d.notrip,
  cylinders: d.cylinders.map((cyl, i) => cylinderToJson(cyl, isCylinderUsed(d, i))),
  weightsystems: d.weightsystems.map((ws) => ({
    description: ws.description,
    weightGrams: ws.weight,
    autoFilled: ws.autoFilled,
  })),
  dcs: d.dcs.map(divecomputerToJson),
});

/** The plotted profile of one dive computer. */
export function plotInfoToJson(pi: PlotInfo): PlotInfoJson {
  const entry: PlotEntry[] = [];
  for (let i = 0; i < pi.nr; i += 1) {
    entry.push({
      sec: pi.sec[i],
      depthMm: pi.depth[i],
      temperatureMkelvin: pi.temperature[i],
      ceilingMm: pi.ceiling[i],
      stopdepthMm: pi.stopdepth[i],
      stoptimeSec: pi.stoptime[i],
      ndlSec: pi.ndl[i],
      ttsSec: pi.tts[i],
      rbtSec: pi.rbt[i],
      inDeco: pi.inDeco[i] !== 0,
      // The core's own figures, as opposed to the dive computer's above. Zero unless the plot
      // ran with prefs.calcndltts.
      ndlCalcSec: pi.ndlCalc[i],
      ttsCalcSec: pi.ttsCalc[i],
      stoptimeCalcSec: pi.stoptimeCalc[i],
      stopdepthCalcMm: pi.stopdepthCalc[i],
      inDecoCalc: pi.inDecoCalc[i] !== 0,
      cns: pi.cns[i],
      sac: pi.sac[i],
      smoothedMm: pi.smoothed[i],
      modMm: pi.mod[i],
      eadMm: pi.ead[i],
      endMm: pi.end[i],
      eaddMm: pi.eadd[i],
      o2pressureMbar: pi.o2pressure[i],
      o2setpointMbar: pi.o2setpoint[i],
      scrOcPo2Mbar: pi.scrOcPo2[i],
      pressures: { o2: pi.po2[i], n2: pi.pn2[i], he: pi.phe[i] },
      velocity: pi.velocity[i],
      speed: pi.speed[i],
      heartbeat: pi.heartbeat[i],
      bearing: pi.bearing[i],
      ambpressure: pi.ambpressure[i],
      gfline: pi.gfline[i],
      surfaceGf: pi.surfaceGf[i],
      currentGf: pi.currentGf[i],
      density: pi.density[i],
      icdWarning: pi.icdWarning[i] !== 0,
    });
  }

  // A block of nrCylinders per point: `cylinder + point * nrCylinders`.
  const readings = pi.nr * pi.nrCylinders;
  return {
    nr: pi.nr,
    nrCylinders: pi.nrCylinders,
    maxtimeSec: pi.maxtime,
    meanDepthMm: pi.meandepth,
    maxDepthMm: pi.maxdepth,
    minPressureMbar: pi.minpressure,
    maxPressureMbar: pi.maxpressure,
    minHr: pi.minhr,
    maxHr: pi.maxhr,
    minTempMkelvin: pi.mintemp,
    maxTempMkelvin: pi.maxtemp,
    diveType: pi.diveType as number,
    endtempcoord: pi.endtempcoord,
    maxpp: pi.maxpp,
    waypointAboveCeiling: pi.waypointAboveCeiling,
    entry,
    pressures: {
      sensor: Array.from(pi.sensorPressure.subarray(0, readings)),
      interpolated: Array.from(pi.interpolatedPressure.subarray(0, readings)),
    },
  };
}

export const diveSiteToJson = (ds: DiveSite): DiveSiteJson => ({
  uuid: ds.uuid,
  name: ds.name,
  latUdeg: ds.location.lat,
  lonUdeg: ds.location.lon,
  hasGps: hasGpsLocation(ds),
  description: ds.description,
  notes: ds.notes,
  diveCount: ds.dives.length,
  taxonomy: ds.taxonomy.map(({ category, value, origin }) => ({
    category: category as number,
    value,
    origin: origin as number,
  })),
});

/** `stats_t`, core/statistics.h */
export type StatsValues = {
  period: number;
  selectionSize: number;
  totalTime: number;
  totalAverageDepthTime: number;
  shortestTime: number;
  longestTime: number;
  maxDepth: number;
  minDepth: number;
  avgDepth: number;
  combinedMaxDepth: number;
  maxSac: number;
  minSac: number;
  avgSac: number;
  totalSacTime: number;
  maxTemp: number;
  minTemp: number;
  combinedTemp: number;
  combinedCount: number;
  isYear: boolean;
  isTrip: boolean;
  location: string;
};

export const statsToJson = (s: StatsValues): StatsJson => ({
  period: s.period,
  selectionSize: s.selectionSize,
  totalTimeSec: s.totalTime,
  totalAverageDepthTimeSec: s.totalAverageDepthTime,
  shortestTimeSec: s.shortestTime,
  longestTimeSec: s.longestTime,
  maxDepthMm: s.maxDepth,
  minDepthMm: s.minDepth,
  avgDepthMm: s.avgDepth,
  combinedMaxDepthMm: s.combinedMaxDepth,
  maxSacMlPerMin: s.maxSac,
  minSacMlPerMin: s.minSac,
  avgSacMlPerMin: s.avgSac,
  totalSacTimeSec: s.totalSacTime,
  maxTempMkelvin: s.maxTemp,
  minTempMkelvin: s.minTemp,
  combinedTempMkelvin: s.combinedTemp,
  combinedCount: s.combinedCount,
  isYear: s.isYear,
  isTrip: s.isTrip,
  location: s.location,
});

/** `stats_summary`, core/statistics.h */
export type StatsSummaryValues = {
  statsYearly: readonly StatsValues[];
  statsMonthly: readonly StatsValues[];
  statsByTrip: readonly StatsValues[];
  statsByType: readonly StatsValues[];
  statsByDepth: readonly StatsValues[];
  statsByTemp: readonly StatsValues[];
};

export const statsSummaryToJson = (
  s: StatsSummaryValues,
): Record<'yearly' | 'monthly' | 'byTrip' | 'byType' | 'byDepth' | 'byTemp', StatsJson[]> => ({
  yearly: s.statsYearly.map(statsToJson),
  monthly: s.statsMonthly.map(statsToJson),
  byTrip: s.statsByTrip.map(statsToJson),
  byType: s.statsByType.map(statsToJson),
  byDepth: s.statsByDepth.map(statsToJson),
  byTemp: s.statsByTemp.map(statsToJson),
});

/** One quantity of unitsFromJson(), whose two spellings are `metric` and `imperial`. */
function readUnit<E>(
  units: Record<string, unknown>,
  key: string,
  metric: [string, E],
  imperial: [string, E],
  base: E,
): E {
  const value = units[key];
  if (value === undefined || value === null) return base;
  if (typeof value !== 'string') fail(`units.${key} must be a string`);
  if (value === metric[0]) return metric[1];
  if (value === imperial[0]) return imperial[1];
  return fail(`units.${key} must be '${metric[0]}' or '${imperial[0]}'`);
}

/**
 * The other direction, for the few calls whose text the core writes itself (planner notes,
 * statistics, CSV): `prefs.units` out of the app's choice, { depth: 'ft', pressure: 'bar' }.
 * A quantity left out keeps the unit of `base`.
 */
export function unitsFromJson(given: unknown, base: Readonly<Units>): Units {
  if (typeof given !== 'object' || given === null || Array.isArray(given)) {
    fail("argument 'units' must be an object");
  }
  const u = given as Record<string, unknown>;
  return {
    ...base,
    length: readUnit(u, 'depth', ['m', LengthUnit.METERS], ['ft', LengthUnit.FEET], base.length),
    pressure: readUnit(
      u,
      'pressure',
      ['bar', PressureUnit.BAR],
      ['psi', PressureUnit.PSI],
      base.pressure,
    ),
    volume: readUnit(u, 'volume', ['l', VolumeUnit.LITER], ['cuft', VolumeUnit.CUFT], base.volume),
    temperature: readUnit(
      u,
      'temperature',
      ['C', TemperatureUnit.CELSIUS],
      ['F', TemperatureUnit.FAHRENHEIT],
      base.temperature,
    ),
    weight: readUnit(u, 'weight', ['kg', WeightUnit.KG], ['lbs', WeightUnit.LBS], base.weight),
  };
}

export enum UnitSystem {
  METRIC,
  IMPERIAL,
  PERSONALIZE,
}

/** What a combination amounts to, as the desktop's preferences derive it. */
export function unitSystemOf(u: Units): UnitSystem {
  const same = (other: Readonly<Units>): boolean =>
    u.length === other.length &&
    u.pressure === other.pressure &&
    u.volume === other.volume &&
    u.temperature === other.temperature &&
    u.weight === other.weight;
  if (same(SI_UNITS)) return UnitSystem.METRIC;
  return same(IMPERIAL_UNITS) ? UnitSystem.IMPERIAL : UnitSystem.PERSONALIZE;
}

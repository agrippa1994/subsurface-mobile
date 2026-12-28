// AI-generated (Claude)
// What the logbook looks like in Apple Health, and how to get it there.
//
// Every dive becomes one HealthKit workout of type "underwater diving" (iOS 17),
// with its depth profile as underwater depth samples, its water temperatures,
// any heart rate the computer recorded, the dive site as the workout's route, the
// dive computer as the HKDevice, and the rest of the log entry as metadata. This
// file decides all of that; modules/dive-health only writes what it is handed.
//
// Reconciliation lives in health-plan.ts. Only the mapping runs here.

import {
  HealthPart,
  type HealthDevice,
  type HealthDive,
  type HealthEvent,
  type HealthPoint,
  type HealthQuantity,
} from '../../modules/dive-health/src/types';
import { MANUAL_DC_MODEL, PLANNED_DC_MODEL } from './dive-basics';
import { wasDived } from './dive-list';
import { fnv1a32, hex32 } from './fnv1a';
import { englishGasName } from './gas';
import type { Dive, DiveSite, DiveSummary, PlotEntry } from './index';
import { instantOf, zoneOf } from './wall-clock';

/** Bumped whenever the mapping below changes, so every dive is written again. */
export const HEALTH_FORMAT_VERSION = 1;

/** At most one depth (or heart rate) sample per this many seconds. */
const SAMPLE_SPACING_SEC = 5;

/** Events past this many are left out; a workout is not a dive computer log. */
const MAX_EVENTS = 100;

/** Notes are cut to this many characters; metadata is not meant for essays. */
const MAX_NOTES = 2000;

/** The facts about a dive the sync compares on: a HealthDive without its samples. */
export type HealthDiveInfo = Omit<HealthDive, 'depth' | 'waterTemperature' | 'heartRate'>;

/** Whether a dive belongs in Health at all. */
export function shouldSync(
  dive: Pick<DiveSummary, 'planned' | 'invalid' | 'durationSec'>,
): boolean {
  return wasDived(dive) && dive.durationSec > 0;
}

/** Prefer computer-assigned identifiers. Never use a process-local dive id. */
export function diveIdentity(dive: Pick<Dive, 'when' | 'dcs'>): string {
  const identities = dive.dcs.flatMap((dc) =>
    dc.deviceId && dc.diveId ? [`subsurface:dc:${dc.deviceId}:${dc.diveId}`] : [],
  );
  return identities.sort()[0] ?? `subsurface:${dive.when}`;
}

function celsius(mkelvin: number): number | null {
  return mkelvin > 0 ? Math.round((mkelvin - 273150) / 10) / 100 : null;
}

function meters(mm: number): number {
  return Math.round(mm) / 1000;
}

/** Salinity in g per 10 l, as the core keeps it: 10000 is fresh water, 10300 sea water. */
function salinityOf(dive: Dive): 'fresh' | 'salt' | null {
  const value = dive.userSalinity || dive.salinity || dive.dcs[0]?.salinity || 0;
  if (value <= 0) {
    return null;
  }
  return value <= 10050 ? 'fresh' : 'salt';
}

const DIVE_MODES = ['Open circuit', 'CCR', 'pSCR', 'Freedive'];

/**
 * The dive computer as an HKDevice. The core keeps one model string, "Shearwater
 * Perdix 2"; the maker is split off it by the vendors libdivecomputer knows.
 */
export function healthDevice(dive: Dive, vendors: readonly string[]): HealthDevice | null {
  const dc = dive.dcs[0];
  const model = dc?.model.trim() ?? '';
  if (!dc || model === '' || model === PLANNED_DC_MODEL || model === MANUAL_DC_MODEL) {
    return null;
  }
  const vendor = [...vendors]
    .sort((a, b) => b.length - a.length)
    .find((name) => model.toLowerCase().startsWith(`${name.toLowerCase()} `));
  return {
    name: model,
    manufacturer: vendor ?? null,
    model: vendor ? model.slice(vendor.length + 1).trim() : model,
    firmware: dc.fwVersion.trim() || null,
    serial: dc.serial.trim() || null,
  };
}

function siteTaxonomy(site: DiveSite | undefined): string {
  if (!site) {
    return '';
  }
  return site.taxonomy
    .filter((entry) => entry.value.trim() !== '')
    .map((entry) => entry.value.trim())
    .join(', ');
}

/** Collisions only cost a skipped rewrite, never data. */
function fingerprint(text: string): string {
  return hex32(fnv1a32(text));
}

/**
 * Everything about a dive that goes into Health except its samples, and the
 * hash it is compared on. withSamples completes the fingerprint.
 *
 * The hash covers the dive's wall clock start, not the instant: an old dive
 * dived in no recorded zone would otherwise move, and be written again, every
 * time the phone crossed a time zone.
 */
export function healthDiveInfo(
  dive: Dive,
  key: string,
  site: DiveSite | undefined,
  vendors: readonly string[],
): HealthDiveInfo {
  const dc = dive.dcs[0];
  const timezoneOffsetSec = zoneOf(dc);
  const startMs = instantOf(dive.when, timezoneOffsetSec);

  const metadata: Record<string, string | number> = {};
  const text = (name: string, value: string) => {
    if (value.trim() !== '') {
      metadata[name] = value.trim();
    }
  };
  const number = (name: string, value: number) => {
    if (Number.isFinite(value) && value > 0) {
      metadata[name] = value;
    }
  };
  number('SubsurfaceDiveNumber', dive.number);
  text('SubsurfaceDiveSite', site?.name ?? dive.siteName);
  text('SubsurfaceDiveSiteRegion', siteTaxonomy(site));
  text('SubsurfaceTrip', dive.tripLocation);
  text('SubsurfaceBuddy', dive.buddy);
  text('SubsurfaceDiveGuide', dive.diveguide);
  text('SubsurfaceSuit', dive.suit);
  text('SubsurfaceTags', dive.tags.join(', '));
  text('SubsurfaceNotes', dive.notes.slice(0, MAX_NOTES));
  number('SubsurfaceRating', dive.rating);
  number('SubsurfaceVisibility', dive.visibility);
  text('SubsurfaceDiveMode', DIVE_MODES[dive.divemode] ?? '');
  const gases = dive.cylinders
    .filter((cylinder) => cylinder.used || cylinder.manuallyAdded)
    .map((cylinder) => {
      const parts = [englishGasName(cylinder.gasmix)];
      if (cylinder.description.trim() !== '') {
        parts.push(cylinder.description.trim());
      }
      const start = cylinder.startMbar || cylinder.sampleStartMbar;
      const end = cylinder.endMbar || cylinder.sampleEndMbar;
      if (start > 0 && end > 0) {
        parts.push(`${Math.round(start / 1000)}-${Math.round(end / 1000)} bar`);
      }
      return parts.join(' ');
    });
  text('SubsurfaceGas', gases.join('; '));
  number('SubsurfaceCNS', dive.maxcns || dive.cns);
  number('SubsurfaceOTU', dive.otu);
  number('SubsurfaceSurfaceIntervalSec', dc?.surfaceTimeSec ?? 0);
  text('SubsurfaceDiveComputer', dc?.model ?? '');
  for (const dcExtra of dc?.extraData ?? []) {
    // Battery levels, deco model, gradient factors as the computer saw them.
    text(`SubsurfaceComputer${dcExtra.key.replace(/[^A-Za-z0-9]/g, '')}`, dcExtra.value);
  }

  const quantities: HealthQuantity[] = [];
  const quantity = (name: string, value: number | null, unit: HealthQuantity['unit']) => {
    if (value !== null && Number.isFinite(value) && value > 0) {
      quantities.push({ key: name, value, unit });
    }
  };
  quantity('SubsurfaceMaximumDepth', meters(dive.maxDepthMm), 'm');
  quantity('SubsurfaceAverageDepth', meters(dive.meanDepthMm), 'm');
  // A water temperature of 0 C is a real reading, but the core cannot tell it
  // from "none"; it is left out like the core leaves it out.
  quantity(
    'SubsurfaceMinimumWaterTemperature',
    celsius(dive.minTempMkelvin || dive.waterTempMkelvin),
    'degC',
  );
  // `sac` is ml/min at the surface.
  quantity('SubsurfaceSAC', dive.sac > 0 ? Math.round(dive.sac / 10) / 100 : null, 'L/min');
  quantity(
    'SubsurfaceSurfacePressure',
    dive.surfacePressureMbar > 0 ? dive.surfacePressureMbar / 10 : null,
    'kPa',
  );
  quantity(
    'SubsurfaceWeight',
    dive.totalWeightGrams > 0 ? dive.totalWeightGrams / 1000 : null,
    'kg',
  );

  const events: HealthEvent[] = (dc?.events ?? [])
    .filter((event) => !event.hidden && event.timeSec >= 0 && event.timeSec <= dive.durationSec)
    .slice(0, MAX_EVENTS)
    .map((event) => ({
      sec: event.timeSec,
      name:
        event.gasmix !== undefined
          ? `${event.name || 'gaschange'}: ${englishGasName(event.gasmix)}`
          : event.name,
    }))
    .filter((event) => event.name.trim() !== '');

  const location =
    site && site.hasGps ? { latitude: site.latUdeg / 1e6, longitude: site.lonUdeg / 1e6 } : null;

  const compared = {
    key,
    timezoneOffsetSec,
    salinity: salinityOf(dive),
    airTempC: celsius(dive.airTempMkelvin || dc?.airTempMkelvin || 0),
    location,
    device: healthDevice(dive, vendors),
    events,
    metadata,
    quantities,
  };
  const hash = fingerprint(
    JSON.stringify({
      version: HEALTH_FORMAT_VERSION,
      when: dive.when,
      durationSec: dive.durationSec,
      samples: dive.dcs.map((entry) => entry.sampleCount),
      ...compared,
    }),
  );
  return { ...compared, startMs, endMs: startMs + dive.durationSec * 1000, hash };
}

/**
 * Thins a series to one point per `spacing` seconds, keeping the first and
 * last points and any point that is a new extreme, so the maximum depth of a
 * one-second log survives being thinned to five.
 */
function thin(points: HealthPoint[], spacing: number): HealthPoint[] {
  const out: HealthPoint[] = [];
  let max = -Infinity;
  for (let i = 0; i < points.length; i++) {
    const point = points[i];
    const last = out[out.length - 1];
    const isLast = i === points.length - 1;
    const isPeak = point.value > max;
    max = Math.max(max, point.value);
    if (last && point.sec <= last.sec) {
      continue;
    }
    if (!last || isLast || isPeak || point.sec - last.sec >= spacing) {
      out.push(point);
    }
  }
  return out;
}

/** Keeps a point only where the value changed, plus the last one. */
function changes(points: HealthPoint[]): HealthPoint[] {
  return points.filter(
    (point, i) => i === 0 || i === points.length - 1 || point.value !== points[i - 1].value,
  );
}

/**
 * The samples HealthKit gets out of a dive's plotted profile: depth, water
 * temperature and heart rate, inside the dive's own time span. The plot pads
 * the profile beyond the dive; those entries are dropped.
 */
export function healthSamples(
  entries: readonly PlotEntry[],
  durationSec: number,
): Pick<HealthDive, 'depth' | 'waterTemperature' | 'heartRate'> {
  const inside = entries.filter((entry) => entry.sec >= 0 && entry.sec <= durationSec);
  const depth = thin(
    inside
      .filter((entry) => entry.depthMm >= 0)
      .map((entry) => ({ sec: entry.sec, value: meters(entry.depthMm) })),
    SAMPLE_SPACING_SEC,
  );
  const waterTemperature = changes(
    inside
      .map((entry) => ({ sec: entry.sec, value: celsius(entry.temperatureMkelvin) }))
      .filter((point): point is HealthPoint => point.value !== null)
      .filter((point, i, all) => i === 0 || point.sec > all[i - 1].sec),
  );
  const heartRate = thin(
    inside
      .filter((entry) => entry.heartbeat > 0)
      .map((entry) => ({ sec: entry.sec, value: entry.heartbeat })),
    SAMPLE_SPACING_SEC,
  );
  return { depth, waterTemperature, heartRate };
}

/** What the sync compares of a dive's series, without holding on to the series. */
export type SeriesFingerprint = {
  hash: string;
  /** Which series there are, in the bits of `HealthPart`. */
  components: number;
};

/** Hash the actual exported series, including timestamps and corrected readings. */
export function seriesFingerprint(samples: ReturnType<typeof healthSamples>): SeriesFingerprint {
  return {
    hash: fingerprint(JSON.stringify(samples)),
    components:
      (samples.depth.length ? HealthPart.depth : 0) |
      (samples.waterTemperature.length ? HealthPart.waterTemperature : 0) |
      (samples.heartRate.length ? HealthPart.heartRate : 0),
  };
}

export function fullHash(info: HealthDiveInfo, series: SeriesFingerprint): string {
  return info.hash + '-' + series.hash;
}

export function requiredComponents(info: HealthDiveInfo, series: SeriesFingerprint): number {
  return series.components | (info.location ? HealthPart.route : 0);
}

export function withSamples(
  info: HealthDiveInfo,
  samples: ReturnType<typeof healthSamples>,
): HealthDive {
  return { ...info, ...samples, hash: fullHash(info, seriesFingerprint(samples)) };
}

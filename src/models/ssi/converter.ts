// AI-generated (Claude)
// Subsurface dive -> SSI `save_divelog` payload.
//
// The ssi-log project converts a raw Suunto JSON export; this app never sees
// one. It has the dive already parsed by the Subsurface core, which is a
// strictly better source: depth, temperature, NDL and both gradient factors
// come out of the same plot the profile screen draws, so what SSI receives is
// what the diver looked at.
//
// Everything here is pure so it stays covered by vitest in Node. The units the
// core hands over (mm, mbar, mkelvin, ml, g, microdegrees) are converted with
// the helpers in ../units - never inline, so metric and imperial cannot drift.
//
// Two deliberate limits:
//   - Only the first dive computer and the first cylinder are represented. SSI
//     has no multi-computer concept, and its single-tank fields are what its
//     own app fills.
//   - CCR, pSCR and freedives are posted as open-circuit dives. SSI models
//     those with whole separate field families (the `_ccr_`, `_scr_` and
//     `_frd_` blocks) that we have no capture of.

import type { DiveLog, DiveRecord } from 'divessi-client';
import type { Cylinder, Dive, DiveSite, PlotInfo } from '../index';
import { CylinderUse, plotPressureAt } from '../index';
import { BLANK_SSI_DIVE } from './blank-dive';
import { gfNowPercent } from '../profile-plot';
import {
  mbarToBar,
  mbarToPsi,
  mkelvinToCelsius,
  mlToLiters,
  mmToFeet,
  mmToMeters,
  udegToDegrees,
} from '../units';

/**
 * The interval the SSI app records at, and therefore the grid the datasets are
 * resampled onto. The core's plot is per-sample - often every second, and
 * denser still around events - which would trip SSI's payload limits on a long
 * dive and buy nothing: its charts cannot resolve it.
 */
export const SAMPLE_INTERVAL_SEC = 5;

/** The legacy imported profile marks every sample as dive-active (bit 27). */
const SSI_DIVE_ACTIVE_FLAG = 0x08000000;

/**
 * Field values lifted verbatim from the request the real SSI app sends
 * (ssi-log/samples/create-dive.json). They are opaque ids into taxonomies we
 * have no listing of, so they are copied rather than derived.
 */
const SSI_CONSTANTS = {
  diveType: 0,
  varDivetypeId: 24,
  varWatertypeId: 4,
  varTanktypeId: 19,
  frdDivetypeId: 50,
} as const;

export type SsiConversionInput = {
  dive: Dive;
  profile: PlotInfo;
  /** The dive's site, for its position. Absent when the dive has none. */
  site?: DiveSite;
  /** The SSI site the dive is being filed under. */
  ssiSiteId: number;
  /**
   * The SSI buddies on the dive, by their id in the diver's SSI buddy list.
   * Not derived from `dive.buddy`: that is free text and SSI wants ids, and the
   * two logbooks share no identity to map between them.
   */
  ssiBuddyIds: number[];
  /** The dive's number in the SSI logbook, which is not `dive.number`. */
  nr: number;
  /** Fresh random UUID generated for this upload. */
  diveRef: string;
};

function round(value: number, digits: number): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function celsiusToFahrenheit(c: number): number {
  return (c * 9) / 5 + 32;
}

/** A value the core uses 0 for when it has nothing, mapped to SSI's null. */
function orNull(value: number): number | null {
  return value > 0 ? value : null;
}

/**
 * The cylinder the dive was breathed from, which SSI's single set of tank
 * fields describes.
 *
 * Not simply `cylinders[0]`: a dive's list can lead with a deco or oxygen
 * cylinder, or with one the diver added and never used, and filing a stage
 * bottle's size and pressures as the dive's tank would be plainly wrong. So
 * open-circuit cylinders come first, and among those the one the samples or
 * gas-switch events actually refer to. The final fallback keeps a dive whose
 * cylinders are all marked unused from losing its pressures entirely.
 */
function primaryCylinder(dive: Dive): Cylinder | undefined {
  const breathing = dive.cylinders.filter((cylinder) => cylinder.use === CylinderUse.OcGas);
  return breathing.find((cylinder) => cylinder.used) ?? breathing[0] ?? dive.cylinders[0];
}

/**
 * The dive's start as the diver's own clock read it.
 *
 * `dive.when` already is that clock: the core stores the wall-clock time the
 * dive was logged at as if it were UTC (`utc_mktime()` on the local fields), so
 * the UTC getters read it back unchanged. The computer's recorded zone
 * (`timezoneOffset`) is only a label next to that time in desktop Subsurface and
 * must not be added - nor may the phone's zone be applied, or a dive logged in
 * Egypt would move an hour or two on import. SSI stores no zone either, only the
 * reading.
 */
function localParts(dive: Dive): {
  date: string;
  time: string;
  datetime: string;
} {
  const local = new Date(dive.when * 1000);

  const pad = (value: number, width = 2) => String(value).padStart(width, '0');
  const date = `${local.getUTCFullYear()}-${pad(local.getUTCMonth() + 1)}-${pad(local.getUTCDate())}`;
  const hours = pad(local.getUTCHours());
  const minutes = pad(local.getUTCMinutes());
  const seconds = pad(local.getUTCSeconds());

  return {
    date,
    time: `${hours}:${minutes}`,
    // The separator really is a '+' rather than a space or a 'T'. SSI is
    // lenient about it - the captured request has something odder still - but
    // this is the form its own importer emits.
    datetime: `${date}+${hours}:${minutes}:${seconds}.${pad(local.getUTCMilliseconds(), 3)}`,
  };
}

/**
 * The plot's entries on the fixed grid, one per interval: for each grid second
 * the last entry at or before it, so a resampled point is a reading that
 * happened rather than an interpolation between two.
 */
function resample(profile: PlotInfo): { entryIndex: number; sec: number }[] {
  const entries = profile.entry;
  if (entries.length === 0) {
    return [];
  }

  const end = entries[entries.length - 1].sec;
  const points: { entryIndex: number; sec: number }[] = [];

  let cursor = 0;
  for (let sec = 0; sec <= end; sec += SAMPLE_INTERVAL_SEC) {
    while (cursor + 1 < entries.length && entries[cursor + 1].sec <= sec) {
      cursor++;
    }
    points.push({ entryIndex: cursor, sec });
  }

  return points;
}

/**
 * Temperatures with the gaps closed. The core reports 0 mkelvin for a sample
 * the computer did not take a reading at, and a 0 would land in SSI's chart as
 * -273 C, so each gap takes the nearest reading on either side - the same
 * nearest-neighbour fill the Suunto converter does.
 */
function filledTemperatures(profile: PlotInfo, points: { entryIndex: number }[]): number[] {
  const raw = points.map((point) => profile.entry[point.entryIndex].temperatureMkelvin);

  let lastKnown = -1;
  const forward: number[] = new Array(raw.length).fill(0);
  for (let i = 0; i < raw.length; i++) {
    if (raw[i] > 0) {
      lastKnown = i;
    }
    forward[i] = lastKnown;
  }

  let nextKnown = -1;
  const backward: number[] = new Array(raw.length).fill(0);
  for (let i = raw.length - 1; i >= 0; i--) {
    if (raw[i] > 0) {
      nextKnown = i;
    }
    backward[i] = nextKnown;
  }

  return raw.map((value, i) => {
    if (value > 0) {
      return mkelvinToCelsius(value);
    }
    const before = forward[i];
    const after = backward[i];
    if (before < 0 && after < 0) {
      return 0;
    }
    if (before < 0) {
      return mkelvinToCelsius(raw[after]);
    }
    if (after < 0) {
      return mkelvinToCelsius(raw[before]);
    }
    return mkelvinToCelsius(i - before <= after - i ? raw[before] : raw[after]);
  });
}

/** The per-sample records SSI stores alongside the flat datasets. */
export function buildSsiSamples(profile: PlotInfo): DiveRecord[] {
  const points = resample(profile);
  const temperatures = filledTemperatures(profile, points);

  return points.map((point, index) => {
    const entry = profile.entry[point.entryIndex];
    const pressureMbar = plotPressureAt(profile, point.entryIndex, 0);
    const sample: DiveRecord = {
      n: index + 1,
      t: point.sec * 1000,
      d: round(mmToMeters(entry.depthMm), 2),
      // The core carries velocity as an enum band rather than a rate, so there
      // is no honest number to put here. SSI's own importer sends 0 as well.
      s: 0,
      te: round(temperatures[index], 2),
      ndl: round(Math.min(entry.ndlSec / 60, 99), 1),
      // SSI wants both as percentages. The core does not hand them over in the
      // same unit - surfaceGf already is one, currentGf is a raw fraction of
      // the M-value - so only the latter is scaled. See gfNowPercent.
      gs: round(entry.surfaceGf, 2),
      gn: round(gfNowPercent(entry), 2),
      // Alarms and phase would have to be inferred from the profile.
      a: 0,
      mf: SSI_DIVE_ACTIVE_FLAG,
      o: false,
      dr: false,
    };

    if (pressureMbar > 0) {
      sample.pressure = round(mbarToBar(pressureMbar), 2);
    }

    return sample;
  });
}

/**
 * A dataset field: SSI takes these as a JSON array serialized *into* a string
 * field, not as a nested array.
 */
function dataset(values: (number | null)[]): string {
  return JSON.stringify(values);
}

export function convertDiveToSsi({
  dive,
  profile,
  site,
  ssiSiteId,
  ssiBuddyIds,
  nr,
  diveRef,
}: SsiConversionInput): DiveLog {
  const when = localParts(dive);
  const dc = dive.dcs[0];
  // One cylinder feeds the volume and both pressures, so the three always
  // describe the same tank.
  const cylinder = primaryCylinder(dive);
  const samples = buildSsiSamples(profile);

  const minTempMkelvin = dive.minTempMkelvin || dive.waterTempMkelvin;
  const maxTempMkelvin = dive.maxTempMkelvin;
  const minTempC = minTempMkelvin > 0 ? round(mkelvinToCelsius(minTempMkelvin), 2) : null;
  const maxTempC = maxTempMkelvin > 0 ? round(mkelvinToCelsius(maxTempMkelvin), 2) : null;

  const startMbar = cylinder ? cylinder.startMbar || cylinder.sampleStartMbar : 0;
  const endMbar = cylinder ? cylinder.endMbar || cylinder.sampleEndMbar : 0;

  const hasPressure = samples.some((sample) => sample.pressure !== undefined);
  const tankPressureDataset = hasPressure
    ? dataset(
        samples.map((sample) => (typeof sample.pressure === 'number' ? sample.pressure : null)),
      )
    : null;

  // "Suunto EON Steel" -> manufacturer "Suunto", which is how SSI groups
  // computers. A model with no space is its own manufacturer.
  const model = dc?.model ?? '';
  const manufacturer = model.split(' ')[0] || null;
  const serial = dc?.serial || null;

  const latitude = site?.hasGps ? round(udegToDegrees(site.latUdeg), 6) : null;
  const longitude = site?.hasGps ? round(udegToDegrees(site.lonUdeg), 6) : null;

  return {
    ...BLANK_SSI_DIVE,

    // --- Bookkeeping ---
    odin_user_log_nr: nr,

    // --- Core dive data ---
    odin_user_log_datetime: when.datetime,
    odin_user_log_date: when.date,
    odin_user_log_entry_time: when.time,
    odin_user_log_depth_m: round(mmToMeters(dive.maxDepthMm), 2),
    odin_user_log_depth_ft: round(mmToFeet(dive.maxDepthMm), 2),
    odin_user_log_avg_depth_m: round(mmToMeters(dive.meanDepthMm), 2),
    odin_user_log_avg_depth_ft: round(mmToFeet(dive.meanDepthMm), 2),
    odin_user_log_divetime: round(dive.durationSec / 60, 1),
    odin_user_log_dive_type: SSI_CONSTANTS.diveType,
    odin_user_log_watertemp_c: minTempC,
    odin_user_log_watertemp_f: minTempC === null ? null : round(celsiusToFahrenheit(minTempC), 2),
    odin_user_log_watertemp_max_c: maxTempC,
    odin_user_log_watertemp_max_f:
      maxTempC === null ? null : round(celsiusToFahrenheit(maxTempC), 2),

    // --- Pressure ---
    odin_user_log_pressure_start_bar: startMbar > 0 ? round(mbarToBar(startMbar), 2) : null,
    odin_user_log_pressure_start_psi: startMbar > 0 ? Math.round(mbarToPsi(startMbar)) : null,
    odin_user_log_pressure_end_bar: endMbar > 0 ? round(mbarToBar(endMbar), 2) : null,
    odin_user_log_pressure_end_psi: endMbar > 0 ? Math.round(mbarToPsi(endMbar)) : null,

    // --- Site, buddies, gear ---
    odin_user_log_dive_sites_id: ssiSiteId,
    odin_user_log_buddy_ids: ssiBuddyIds,
    odin_user_log_comment: dive.notes.trim() === '' ? null : dive.notes,

    // --- Variables ---
    odin_user_log_var_divetype_id: SSI_CONSTANTS.varDivetypeId,
    odin_user_log_var_watertype_id: SSI_CONSTANTS.varWatertypeId,
    odin_user_log_var_tanktype_id: SSI_CONSTANTS.varTanktypeId,
    odin_user_log_weight_kg:
      dive.totalWeightGrams > 0 ? round(dive.totalWeightGrams / 1000, 2) : null,
    // Null when the logbook has no size for the tank, which is the normal
    // state of a dive straight off a computer: a dive computer does not know
    // what cylinder it was breathing. Filling it in the dive editor is what
    // gives SSI a number here. Left in litres alone because that is what the
    // real SSI request does - it sends tank_vol_l and leaves cuft null, unlike
    // every other measurement, which it sends in both units.
    odin_user_log_tank_vol_l:
      cylinder && cylinder.sizeMl > 0 ? round(mlToLiters(cylinder.sizeMl), 2) : null,
    odin_user_log_amv_l: dive.sac > 0 ? round(mlToLiters(dive.sac), 2) : null,

    // --- Freediving ---
    odin_user_log_frd_divetype_id: SSI_CONSTANTS.frdDivetypeId,

    // --- Dive computer ---
    odin_user_log_diveComputer: model || null,
    odin_user_log_divecomputer_name: model || null,
    odin_user_log_divecomputer_serial_nr: serial,
    odin_user_log_divecomputer_firmware: dc?.fwVersion || null,
    odin_user_log_divecomputer_manufacturer: manufacturer,
    // The hardware reference stays stable across uploads.
    odin_user_log_divecomputer_ref: model ? `${model}_${serial ?? ''}` : null,
    // Each upload has its own random dive reference.
    odin_user_log_divecomputer_dive_ref: diveRef,

    // --- Datasets ---
    odin_user_log_depthDataset: dataset(samples.map((sample) => sample.d ?? null)),
    odin_user_log_tempDataset: dataset(samples.map((sample) => sample.te ?? null)),
    // Unlike the Suunto path, which had no reliable gf-at-depth series, both
    // curves come out of the core's plot - the same two the profile draws.
    odin_user_log_gfnowDataset: dataset(samples.map((sample) => sample.gn ?? 0)),
    odin_user_log_gfSurfDataset: dataset(samples.map((sample) => sample.gs ?? null)),
    odin_user_log_tankPressureDataset: tankPressureDataset,
    odin_user_log_pressureDataset: tankPressureDataset,
    odin_user_log_diveSamples: JSON.stringify(samples),

    // --- Decompression ---
    odin_user_log_si_before: orNull(dc?.surfaceTimeSec ?? 0),

    // --- GPS ---
    odin_user_log_pos_start_latitude: latitude,
    odin_user_log_pos_start_longitude: longitude,
  } satisfies DiveLog;
}

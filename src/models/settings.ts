// AI-generated (Claude)
// Preference shape and its (de)serialization.
//
// Kept apart from the query in src/queries/settings.ts so it stays free of
// expo-file-system and can be tested in Node.

import { parseRememberedComputers, type RememberedComputer } from './dive-computer';
import {
  DEFAULT_PLANNER_SETTINGS,
  parsePlannerSettings,
  type PlannerSettings,
} from './planner-settings';
import { DEFAULT_PROFILE_SERIES, type ProfileSeries } from './profile-plot';
import { defaultsOf, field, flag, readFields, whole, type ValuesOf } from './settings-schema';
import { parseStatsConfig } from './stats-chart-config';
import {
  DEFAULT_SURFACE_GF_SETTINGS,
  parseSurfaceGfSettings,
  type SurfaceGfSettings,
} from './surface-gf-pressure';
import type { StatsChartConfig } from './index';
import { METRIC_UNITS, parseUnits, unitPreset, unitsForSystem, type Units } from './units';
import { labelled, t } from '@/i18n';

const SETTINGS_FIELDS = {
  /**
   * One unit per quantity. Metric and imperial are presets of these; anything
   * else is what the legacy app calls "personalized".
   */
  units: field<Units>(METRIC_UNITS, (raw) => parseUnits(raw)),
  /**
   * Buehlmann gradient factors, in percent. The core's own defaults
   * (subsurface/core/pref.cpp, default_prefs). See `clampGradientFactors`.
   */
  gfLow: whole(30),
  gfHigh: whole(75),
  /**
   * What the profile draws; see `ProfileSeries`, which has the defaults. None of them costs
   * a recomputation, only a curve.
   */
  showGfNow: flag(DEFAULT_PROFILE_SERIES.showGfNow),
  showGfSurface: flag(DEFAULT_PROFILE_SERIES.showGfSurface),
  showDcCeiling: flag(DEFAULT_PROFILE_SERIES.showDcCeiling),
  showCalcCeiling: flag(DEFAULT_PROFILE_SERIES.showCalcCeiling),
  threeMeterGrid: flag(DEFAULT_PROFILE_SERIES.threeMeterGrid),
  /** The dive computers downloaded from lately, latest first. */
  diveComputers: field<RememberedComputer[]>([], parseRememberedComputers),
  /**
   * Set the dive computer's clock after a download. Off, as in the legacy app: this changes
   * something on the dive computer.
   */
  syncDiveComputerTime: flag(false),
  /** What the dive planner's settings screen holds. */
  planner: field<PlannerSettings>(DEFAULT_PLANNER_SETTINGS, parsePlannerSettings),
  /** The last chart of the configurable statistics. Null until there has been one. */
  statsChart: field<StatsChartConfig | null>(null, parseStatsConfig),
  /**
   * The cylinder type new dives start with, by its name in the core's tank table,
   * or "" for none - the core's `default_cylinder` (core/pref.h). None, as in the core's
   * default_prefs: a guessed tank would change the SAC.
   */
  defaultCylinder: field('', (raw) => (typeof raw === 'string' ? raw.trim() : '')),
  /** The live surface GF: where the ambient pressure comes from, and the planned next entry. */
  surfaceGf: field<SurfaceGfSettings>(DEFAULT_SURFACE_GF_SETTINGS, parseSurfaceGfSettings),
  /**
   * Mirror the logbook into Apple Health as diving workouts (iOS). Off: writing to Health
   * asks the diver for access, so they turn it on.
   */
  appleHealth: flag(false),
};

export type Settings = ValuesOf<typeof SETTINGS_FIELDS>;

export const DEFAULT_SETTINGS: Settings = defaultsOf(SETTINGS_FIELDS);

/**
 * Allowed range for either gradient factor, in percent. Matches what the
 * bindings clamp to (modules/ssrf-core/cpp/bindings/gradient-factors.cpp); keeping the UI
 * inside it means the value shown is the value the profile was plotted with.
 */
export const GF_RANGE = { min: 10, max: 150 } as const;

function clampGf(value: number, fallback: number): number {
  if (!Number.isFinite(value)) {
    return fallback;
  }
  return Math.min(GF_RANGE.max, Math.max(GF_RANGE.min, Math.round(value)));
}

/**
 * Puts a pair of gradient factors into range and in order. A gf low above gf
 * high has no meaning for the model, so the low one wins and high is raised to
 * it - the same rule the bindings apply, so the two cannot disagree.
 */
export function clampGradientFactors(
  gfLow: number,
  gfHigh: number,
): Pick<Settings, 'gfLow' | 'gfHigh'> {
  const low = clampGf(gfLow, DEFAULT_SETTINGS.gfLow);
  const high = clampGf(gfHigh, DEFAULT_SETTINGS.gfHigh);
  return { gfLow: low, gfHigh: Math.max(low, high) };
}

/**
 * The pair after one of them was moved. The other follows where it has to, so that a stepper
 * never lands on an inverted pair.
 */
export function changeGradientFactors(
  current: Pick<Settings, 'gfLow' | 'gfHigh'>,
  { gfLow = current.gfLow, gfHigh = current.gfHigh }: Partial<Pick<Settings, 'gfLow' | 'gfHigh'>>,
): Pick<Settings, 'gfLow' | 'gfHigh'> {
  return clampGradientFactors(gfHigh < current.gfHigh ? Math.min(gfLow, gfHigh) : gfLow, gfHigh);
}

function legacyUnitSystem(units: Units): 'metric' | 'imperial' {
  const preset = unitPreset(units);
  if (preset !== 'personalized') {
    return preset;
  }
  return units.depth === 'ft' ? 'imperial' : 'metric';
}

/**
 * Reads a settings file. Anything unrecognised, missing or malformed falls back
 * to the default, so an older or hand-edited file never blocks startup.
 */
export function parseSettings(json: string): Settings {
  let raw: Record<string, unknown> | null;
  try {
    raw = JSON.parse(json);
  } catch {
    return DEFAULT_SETTINGS;
  }
  const settings = readFields(SETTINGS_FIELDS, raw);
  return {
    ...settings,
    ...clampGradientFactors(settings.gfLow, settings.gfHigh),
    // Files written before units could be chosen one by one hold only `unitSystem`. That
    // becomes its preset, and any per-quantity entry a later file has wins over it.
    units: parseUnits(
      raw?.units,
      unitsForSystem(raw?.unitSystem === 'imperial' ? 'imperial' : 'metric'),
    ),
  };
}

export function serializeSettings(settings: Settings): string {
  return JSON.stringify({
    ...settings,
    // Still written, for an older build reading this file: it knew only the two
    // presets, and a personalized choice reads best as the system of its depth.
    unitSystem: legacyUnitSystem(settings.units),
  });
}

/** Footers of the Settings sections the three platforms share, so they say the same. */
export const SETTINGS_FOOTERS = {
  get newDives() {
    return t('settings.footer.newDives');
  },
  get decompression() {
    return t('settings.footer.decompression');
  },
  get profile() {
    return t('settings.footer.profile');
  },
};

type ProfileToggleKey = keyof ProfileSeries;

/** The profile's switches, in the order Settings lists them. */
export const PROFILE_TOGGLES: readonly { key: ProfileToggleKey; readonly label: string }[] = (
  ['showDcCeiling', 'showCalcCeiling', 'showGfNow', 'showGfSurface', 'threeMeterGrid'] as const
).map((key) => labelled({ key }, () => t(`settings.profileToggle.${key}`)));

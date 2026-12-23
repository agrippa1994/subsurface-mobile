// AI-generated (Claude)
// The air pressure the surface interval is computed for, and the preferences behind it.

import type { DepthUnit } from './units';
import { t } from '@/i18n';

// --- Ambient pressure -------------------------------------------------------

/** Where the surface interval's ambient pressure comes from, as the diver picks it. */
export type PressureSource = 'barometer' | 'altitude';

/** What the series was computed with in the end, which may be a fallback. */
export type AmbientSource = 'barometer' | 'altitude' | 'default';

/** Standard atmosphere at sea level, mbar: what the core uses for a dive with no pressure. */
export const SEA_LEVEL_MBAR = 1013;

/** The range the binding accepts (cpp/bindings/surface-gf.cpp). */
export const AMBIENT_RANGE_MBAR = { min: 500, max: 1100 } as const;

/** Altitudes the setting takes: sea level to about 5000 m, where the range above ends. */
export const ALTITUDE_RANGE_MM = { min: 0, max: 5_000_000 } as const;

/**
 * Altitude to air pressure with the core's barometric formula
 * (`altitude_to_pressure` in core/units.h): 1013 mbar at sea level, a scale
 * height of 7800 m. The same as the dive planner's altitude, so the two agree.
 */
export function altitudeToMbar(altitudeMm: number): number {
  // int_cast is lrint: round to nearest.
  return Math.round(SEA_LEVEL_MBAR * Math.exp(-altitudeMm / 7_800_000));
}

export function isPlausibleAmbient(mbar: number | null | undefined): mbar is number {
  return (
    typeof mbar === 'number' &&
    Number.isFinite(mbar) &&
    mbar >= AMBIENT_RANGE_MBAR.min &&
    mbar <= AMBIENT_RANGE_MBAR.max
  );
}

export type Ambient = {
  mbar: number;
  source: AmbientSource;
  /** One line saying where the pressure comes from, e.g. "Phone barometer, 1008 mbar". */
  label: string;
  /** Set when the chosen source could not be used. */
  fallbackNote: string | null;
};

export type BarometerState =
  /** Still asking the sensor. */
  | { kind: 'pending' }
  | { kind: 'unavailable' }
  | { kind: 'reading'; mbar: number };

/**
 * The ambient pressure the surface interval is computed for. In order: the
 * phone's barometer when chosen and reading, the altitude setting, 1013 mbar.
 */
export function resolveAmbient(
  source: PressureSource,
  altitudeMm: number,
  barometer: BarometerState,
): Ambient {
  if (source === 'barometer' && barometer.kind === 'reading' && isPlausibleAmbient(barometer.mbar)) {
    const mbar = Math.round(barometer.mbar);
    return { mbar, source: 'barometer', label: t('surfaceGf.ambient.barometer', { mbar }), fallbackNote: null };
  }
  let fallbackNote: string | null = null;
  if (source === 'barometer') {
    fallbackNote =
      barometer.kind === 'pending'
        ? t('surfaceGf.ambient.waiting')
        : barometer.kind === 'unavailable'
          ? t('surfaceGf.ambient.noBarometer')
          : t('surfaceGf.ambient.outOfRange');
  }
  if (altitudeMm > 0) {
    const mbar = clampAmbient(altitudeToMbar(altitudeMm));
    return { mbar, source: 'altitude', label: t('surfaceGf.ambient.altitude', { mbar }), fallbackNote };
  }
  return {
    mbar: SEA_LEVEL_MBAR,
    source: 'default',
    label: t('surfaceGf.ambient.seaLevel', { mbar: SEA_LEVEL_MBAR }),
    fallbackNote,
  };
}

function clampAmbient(mbar: number): number {
  return Math.min(AMBIENT_RANGE_MBAR.max, Math.max(AMBIENT_RANGE_MBAR.min, Math.round(mbar)));
}

/** Altitude for display in the diver's depth unit, rounded the way a map shows it. */
export function formatAltitude(altitudeMm: number, unit: DepthUnit): string {
  if (unit === 'ft') {
    return `${Math.round(altitudeMm / 304.8 / 10) * 10} ft`;
  }
  return `${Math.round(altitudeMm / 1000 / 10) * 10} m`;
}

/** The step a stepper moves the altitude by: 100 m or 250 ft (in mm). */
export function altitudeStepMm(unit: DepthUnit): number {
  return unit === 'ft' ? 76_200 : 100_000;
}

// --- Preferences ------------------------------------------------------------

export type SurfaceGfSettings = {
  pressureSource: PressureSource;
  /** Altitude above sea level of where the diver is, mm. 0 is sea level. */
  altitudeMm: number;
  /**
   * When the diver plans to be in the water next, ms since the epoch. A
   * preference rather than dive data: it lives in settings.json, not the log.
   */
  plannedEntryMs: number | null;
};

export const DEFAULT_SURFACE_GF_SETTINGS: SurfaceGfSettings = {
  // The barometer when there is one: it knows the altitude and the weather.
  pressureSource: 'barometer',
  altitudeMm: 0,
  plannedEntryMs: null,
};

export function parseSurfaceGfSettings(raw: unknown): SurfaceGfSettings {
  if (typeof raw !== 'object' || raw === null) {
    return DEFAULT_SURFACE_GF_SETTINGS;
  }
  const value = raw as Record<string, unknown>;
  const altitude = typeof value.altitudeMm === 'number' && Number.isFinite(value.altitudeMm)
    ? Math.round(Math.min(ALTITUDE_RANGE_MM.max, Math.max(ALTITUDE_RANGE_MM.min, value.altitudeMm)))
    : DEFAULT_SURFACE_GF_SETTINGS.altitudeMm;
  const planned = value.plannedEntryMs;
  return {
    pressureSource: value.pressureSource === 'altitude' ? 'altitude' : 'barometer',
    altitudeMm: altitude,
    plannedEntryMs: typeof planned === 'number' && Number.isFinite(planned) ? planned : null,
  };
}

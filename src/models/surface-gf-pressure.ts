// AI-generated (Claude)
// The air pressure the surface interval is computed for, and the preferences behind it.

import { field, whole, type ValuesOf } from './settings-schema';
import { t } from '@/i18n';

// --- Ambient pressure -------------------------------------------------------

/** Where the surface interval's ambient pressure comes from, as the diver picks it. */
export type PressureSource = 'barometer' | 'altitude';

/** What the series was computed with in the end, which may be a fallback. */
export type AmbientSource = 'barometer' | 'altitude' | 'default';

/** Standard atmosphere at sea level, mbar: what the core uses for a dive with no pressure. */
export const SEA_LEVEL_MBAR = 1013;

/** The range the binding accepts (modules/ssrf-core/src/core/api/surface-gf.ts). */
export const AMBIENT_RANGE_MBAR = { min: 500, max: 1100 } as const;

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
 * The ambient pressure the surface interval is computed for. In order: the phone's
 * barometer when chosen and reading, the altitude setting, 1013 mbar. `altitudeMbar` is
 * the pressure the core has for that setting, null at sea level.
 */
export function resolveAmbient(
  source: PressureSource,
  altitudeMbar: number | null,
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
  if (altitudeMbar !== null) {
    const mbar = altitudeMbar;
    return { mbar, source: 'altitude', label: t('surfaceGf.ambient.altitude', { mbar }), fallbackNote };
  }
  return {
    mbar: SEA_LEVEL_MBAR,
    source: 'default',
    label: t('surfaceGf.ambient.seaLevel', { mbar: SEA_LEVEL_MBAR }),
    fallbackNote,
  };
}

// --- Preferences ------------------------------------------------------------

export const SURFACE_GF_FIELDS = {
  // The barometer when there is one: it knows the altitude and the weather.
  pressureSource: field<PressureSource>('barometer', (raw) =>
    raw === 'altitude' ? 'altitude' : 'barometer',
  ),
  /** Altitude above sea level of where the diver is, mm. 0 is sea level. */
  altitudeMm: whole(0, 0, 5_000_000),
  /**
   * When the diver plans to be in the water next, ms since the epoch. A
   * preference rather than dive data: it lives in settings.json, not the log.
   */
  plannedEntryMs: whole<number | null>(null),
};

export type SurfaceGfSettings = ValuesOf<typeof SURFACE_GF_FIELDS>;

// AI-generated (Claude)
// User preferences.
//
// Small enough to keep in one JSON file next to the logbook - there is no
// database in this app on purpose. Reads and writes are synchronous, which is
// fine for a file this size. The shape and its parsing live in
// src/models/settings.ts so they stay testable in Node.
//
// The read is seeded as `initialData` rather than fetched: it cannot throw (it
// falls back to the defaults) and units must not flash imperial-then-metric on
// the first frame of every screen.

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { File, Paths } from 'expo-file-system';
import { useCallback, useEffect, useMemo } from 'react';

import type { Cylinder, GradientFactors, Units } from '@/models';
import { rememberComputer, type RememberedComputer } from '@/models/dive-computer';
import { DEFAULT_PLANNER_SETTINGS, type PlannerSettings } from '@/models/planner-settings';
import type { ProfileSeries } from '@/models/profile-plot';
import {
  changeGradientFactors,
  DEFAULT_SETTINGS,
  parseSettings,
  serializeSettings,
  type Settings,
} from '@/models/settings';
import { queryKeys } from '@/lib/query-keys';
import { configurePreferences, defaultCylinder } from '../../modules/ssrf-core/src';

const SETTINGS_FILENAME = 'settings.json';

function settingsFile(): File {
  return new File(Paths.document, SETTINGS_FILENAME);
}

function readSettings(): Settings {
  try {
    const file = settingsFile();
    return file.exists ? parseSettings(file.textSync()) : DEFAULT_SETTINGS;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function writeSettings(settings: Settings): void {
  const file = settingsFile();
  if (!file.exists) {
    file.create({ intermediates: true });
  }
  file.writeSync(serializeSettings(settings));
}

export function useSettings(): Settings {
  const { data } = useQuery({
    queryKey: queryKeys.settings(),
    queryFn: readSettings,
    initialData: readSettings,
  });
  return data;
}

/**
 * Convenience selector: the units every formatter takes. Selected, so that a
 * preference nothing here reads (the last chart, say) does not re-render a whole list.
 * The object keeps its identity until a unit changes (structural sharing), so it
 * is safe in a dependency list or a query key.
 */
export function useUnits(): Units {
  const { data } = useQuery({
    queryKey: queryKeys.settings(),
    queryFn: readSettings,
    initialData: readSettings,
    select: (settings) => settings.units,
  });
  return data;
}

/**
 * The gradient factors every profile is plotted with. Memoized because it feeds
 * a query key and a queryFn.
 */
export function useGradientFactors(): GradientFactors {
  const { gfLow, gfHigh } = useSettings();
  return useMemo(() => ({ gfLow, gfHigh }), [gfLow, gfHigh]);
}

/**
 * Which series the profile draws: the two gradient factor curves, the two
 * ceilings and the 3 m grid. Purely a display choice: it is deliberately NOT
 * part of `queryKeys.profile()`, unlike gf low and high, because it changes
 * nothing the core computes - every series is in each plot_info already.
 * Keying on it would recompute the whole plot natively on every tap of a switch.
 *
 * Memoized: it feeds the profile chart's path-building memo.
 */
export function useProfileSeries(): ProfileSeries {
  const { showGfNow, showGfSurface, showDcCeiling, showCalcCeiling, threeMeterGrid } = useSettings();
  return useMemo(
    () => ({ showGfNow, showGfSurface, showDcCeiling, showCalcCeiling, threeMeterGrid }),
    [showGfNow, showGfSurface, showDcCeiling, showCalcCeiling, threeMeterGrid],
  );
}

export function useSetProfileSeries(): (patch: Partial<ProfileSeries>) => void {
  return useUpdateSettings().mutate;
}

/**
 * Some of the preferences, or what they become given the ones in force. The second for a
 * change to a part of one (a unit, a planner setting): what a screen has at hand is the
 * preferences of its last render, and a change made since would be undone.
 */
export type SettingsChange = Partial<Settings> | ((current: Settings) => Partial<Settings>);

/**
 * Writes some of the preferences, merged onto the rest. Every setter goes
 * through this: a mutation that rebuilt the whole object would drop the
 * settings it does not know about.
 *
 * A preference that cannot be written still applies for this session; failing the
 * interaction over it would be worse. `strict` is for one that must not be forgotten.
 */
export function useUpdateSettings({ strict = false }: { strict?: boolean } = {}) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (change: SettingsChange): Promise<Settings> => {
      const current = client.getQueryData<Settings>(queryKeys.settings()) ?? readSettings();
      const patch = typeof change === 'function' ? change(current) : change;
      const settings: Settings = { ...current, ...patch };
      try {
        writeSettings(settings);
      } catch (error) {
        if (strict) throw error;
      }
      // Here rather than in onSuccess, which runs later: a second change made in the
      // meantime would start from the old settings and undo this one.
      client.setQueryData(queryKeys.settings(), settings);
      return settings;
    },
  });
}

/** The dive computers offered for a quick download. */
export function useRememberedComputers(): RememberedComputer[] {
  return useSettings().diveComputers;
}

export function useRememberComputer(): (computer: RememberedComputer) => void {
  // `mutate` is stable where the mutation object is not; the download screen's
  // subscription to the module depends on this callback.
  const { mutate } = useUpdateSettings();
  return useCallback(
    (computer: RememberedComputer) =>
      mutate(({ diveComputers }) => ({ diveComputers: rememberComputer(diveComputers, computer) })),
    [mutate],
  );
}

export function useForgetComputers(): () => void {
  const { mutate } = useUpdateSettings();
  return useCallback(() => mutate({ diveComputers: [] }), [mutate]);
}

/** Sets some of the units; a preset is all five at once. */
export function useSetUnits(): (patch: Partial<Units>) => void {
  const { mutate } = useUpdateSettings();
  return useCallback(
    (patch: Partial<Units>) => mutate(({ units }) => ({ units: { ...units, ...patch } })),
    [mutate],
  );
}

/** Sets either gradient factor. The other one gives way, so that they stay in order. */
export function useSetGradientFactors(): (patch: Partial<GradientFactors>) => void {
  const { mutate } = useUpdateSettings();
  return useCallback(
    (patch: Partial<GradientFactors>) =>
      mutate((current) => changeGradientFactors(current, patch)),
    [mutate],
  );
}

/** The planner's settings, which the gas calculator reads and sets too. */
export function usePlannerSettings() {
  const { planner } = useSettings();
  const { mutate } = useUpdateSettings();
  const setPlanner = useCallback(
    (patch: Partial<PlannerSettings>) =>
      mutate((current) => ({ planner: { ...current.planner, ...patch } })),
    [mutate],
  );
  const restorePlanner = useCallback(
    () => mutate({ planner: DEFAULT_PLANNER_SETTINGS }),
    [mutate],
  );
  return { planner, setPlanner, restorePlanner };
}

/** The default cylinder's name, "" for none. */
export function useDefaultCylinderName(): string {
  return useSettings().defaultCylinder;
}

export function useSetDefaultCylinder(): (name: string) => void {
  const { mutate } = useUpdateSettings();
  return useCallback((name: string) => mutate({ defaultCylinder: name }), [mutate]);
}

/**
 * Hands the core the preferences it reads itself and that live in this file, as
 * they change. Mounted once, at the root: a downloaded dive without a cylinder
 * size is filled in by the core from `default_cylinder`, wherever the app is.
 */
export function useSyncCorePreferences(): void {
  const name = useDefaultCylinderName();
  useEffect(() => {
    applyDefaultCylinder(name);
  }, [name]);
}

function applyDefaultCylinder(name: string): void {
  try {
    configurePreferences({ defaultCylinder: name });
  } catch {
    // A type the core no longer knows (an older table) leaves none set: the
    // same as choosing none, and new dives start blank rather than failing.
    configurePreferences({ defaultCylinder: '' });
  }
}

/**
 * What a new cylinder starts as: the core's new cylinder of the default type, or
 * null without one. Read from the core, so size and working pressure are its
 * tank table's, imperial types converted the core's way.
 */
export function useDefaultCylinder(): Cylinder | null {
  const name = useDefaultCylinderName();
  return useMemo(() => {
    if (name === '') {
      return null;
    }
    try {
      // Set first: this can run before the root's effect has.
      applyDefaultCylinder(name);
      return defaultCylinder();
    } catch {
      return null;
    }
  }, [name]);
}

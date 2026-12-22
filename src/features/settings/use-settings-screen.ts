// AI-generated (Claude)
// Everything the Settings screen does, minus the rendering, so the iOS and the
// portable variant of the screen cannot drift apart.

import { useRouter } from 'expo-router';
import { useCallback, useMemo } from 'react';
import { Alert } from 'react-native';

import { useGitSection, type GitSection } from '@/features/git/use-git-section';
import { useMcpSection, type McpSection } from '@/features/mcp/use-mcp-section';
import { useSsiSection, type SsiSection } from '@/features/ssi/use-ssi-section';
import { useTransfer, type Transfer } from '@/features/transfer/use-transfer';
import { operationFailed, operationSucceeded, warned } from '@/lib/haptics';
import { describeError } from '@/models/errors';
import type { ProfileSeries } from '@/models/profile-plot';
import { defaultCylinderOptions, type DefaultCylinderOption } from '@/models/cylinder-edit';
import { plannerOptions } from '../../../modules/ssrf-core/src';
import { useDives, useSites, useTrips } from '@/queries/logbook';
import { useUngroupDives } from '@/queries/logbook-mutations';
import {
  useForgetComputers,
  useGradientFactors,
  useRememberedComputers,
  useProfileSeries,
  useSetProfileSeries,
  useSetGradientFactors,
  useDefaultCylinderName,
  useSetDefaultCylinder,
} from '@/queries/settings';
import { t } from '@/i18n';

import { useAboutSection, type AboutSection } from './use-about-section';
import { useUnitsSection, type UnitsSection } from './use-units-section';

export type SettingsScreen = UnitsSection & AboutSection & {
  /** Import and export (task 11), so the screen has one object to render from. */
  transfer: Transfer;
  /** The download screen, and the dive computers it remembers. */
  diveComputers: { remembered: number; open: () => void; forget: () => void };
  /** New dives: the cylinder type they start with, from the core's tank table. */
  defaultCylinder: {
    value: string;
    /** "None" first, then the core's types with size and working pressure. */
    options: DefaultCylinderOption[];
    /** The chosen option's label. */
    label: string;
    set: (name: string) => void;
  };
  /** Buehlmann gradient factors, in percent, the profile ceiling is computed with. */
  gfLow: number;
  gfHigh: number;
  /** Both setters clamp to GF_RANGE and keep gfLow <= gfHigh. */
  setGfLow: (percent: number) => void;
  setGfHigh: (percent: number) => void;
  /**
   * What the profile draws: the two gradient factor curves, the two ceilings and
   * the 3 m grid. Display only: the core computes every series for every plot
   * regardless, so none costs a recompute.
   */
  profile: ProfileSeries;
  setProfile: (patch: Partial<ProfileSeries>) => void;
  diveCount: number;
  siteCount: number;
  /**
   * Takes every dive out of its trip, after confirming. Trips a build that
   * still autogrouped wrote into the logbook cannot be told from ones the user
   * made in desktop Subsurface (see trips.cpp, ungroup_dives), so this removes
   * all of them and says so before it does.
   */
  ungroupDives: () => void;
  /** Trips in the loaded log, so the row can say what would be removed. */
  tripCount: number;

  /** The SSI section: an account elsewhere, so a status and a way in. */
  ssi: SsiSection;

  /** The git sync section: a status, a sync button and a way to set it up. */
  git: GitSection;

  /** The MCP server: a switch, where it stands, and its URL to copy. */
  mcp: McpSection;
};

export function useSettingsScreen(): SettingsScreen {
  const transfer = useTransfer();
  const { units, unitPreset, setUnitPreset, showUnitRows, setUnit } = useUnitsSection();
  const defaultCylinderName = useDefaultCylinderName();
  const setDefaultCylinder = useSetDefaultCylinder();
  const defaultCylinder = useMemo(() => {
    let tanks: { name: string; sizeMl: number; workingPressureMbar: number }[] = [];
    try {
      tanks = plannerOptions().tanks;
    } catch {
      // No native module (web): only None.
    }
    const options = defaultCylinderOptions(tanks, units);
    return {
      value: defaultCylinderName,
      options,
      label: options.find((option) => option.value === defaultCylinderName)?.label ?? defaultCylinderName,
      set: setDefaultCylinder,
    };
  }, [defaultCylinderName, setDefaultCylinder, units]);
  const { gfLow, gfHigh } = useGradientFactors();
  const setGradientFactors = useSetGradientFactors();

  // Raising gf low past gf high pushes gf high along with it, and lowering gf
  // high pulls gf low down, so a stepper never lands on an inverted pair.
  const setGfLow = useCallback(
    (percent: number) => setGradientFactors({ gfLow: percent, gfHigh }),
    [gfHigh, setGradientFactors],
  );

  const setGfHigh = useCallback(
    (percent: number) => setGradientFactors({ gfLow: Math.min(gfLow, percent), gfHigh: percent }),
    [gfLow, setGradientFactors],
  );
  const profile = useProfileSeries();
  const setProfile = useSetProfileSeries();

  const { data: dives = [] } = useDives();
  const { data: sites = [] } = useSites();
  const ungroupInLog = useUngroupDives();
  const { data: trips = [] } = useTrips();
  const tripCount = trips.length;

  const ungroupDives = useCallback(() => {
    if (tripCount === 0) {
      Alert.alert(t('settingsScreen.noTrips'), t('settingsScreen.noTripsMessage'));
      return;
    }
    warned();
    Alert.alert(
      t('ui.ungroupAllDives'),
      t('settingsScreen.ungroupMessage', { count: tripCount }),
      [
        { text: t('ui.cancel'), style: 'cancel' },
        {
          text: t('settingsScreen.ungroup'),
          style: 'destructive',
          onPress: () => {
            void (async () => {
              try {
                await ungroupInLog.mutateAsync();
                operationSucceeded();
              } catch (error) {
                operationFailed();
                Alert.alert(t('settingsScreen.ungroupFailed'), describeError(error).message);
              }
            })();
          },
        },
      ],
    );
  }, [tripCount, ungroupInLog]);

  const router = useRouter();
  const ssi = useSsiSection();
  const git = useGitSection();
  const mcp = useMcpSection();

  // Fingerprints stay: they are in the logbook, and they belong to the dives.
  const rememberedComputers = useRememberedComputers();
  const forgetComputers = useForgetComputers();
  const openDownload = useCallback(() => router.push('/settings/download'), [router]);
  const diveComputers = useMemo(
    () => ({
      remembered: rememberedComputers.length,
      open: openDownload,
      forget: () => {
        warned();
        Alert.alert(
          t('settingsScreen.forgetTitle'),
          t('settingsScreen.forgetMessage'),
          [
            { text: t('ui.cancel'), style: 'cancel' },
            { text: t('ui.forget'), style: 'destructive', onPress: forgetComputers },
          ],
        );
      },
    }),
    [rememberedComputers.length, openDownload, forgetComputers],
  );

  const about = useAboutSection();

  return {
    transfer,
    diveComputers,
    units,
    unitPreset,
    setUnitPreset,
    showUnitRows,
    setUnit,
    defaultCylinder,
    gfLow,
    gfHigh,
    setGfLow,
    setGfHigh,
    profile,
    setProfile,
    diveCount: dives.length,
    siteCount: sites.length,
    ungroupDives,
    tripCount,
    ssi,
    git,
    mcp,
    ...about,
  };
}

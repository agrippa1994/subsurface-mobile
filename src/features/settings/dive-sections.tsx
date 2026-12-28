// AI-generated (Claude)
// The sections of Settings on how dives are shown and computed: units, gradient factors,
// what the profile draws, and what a new dive starts with.
import { useMemo, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';

import {
  MenuRow,
  Section,
  SegmentedRow,
  StepperRow,
  SwitchRow,
} from '@/components/native-rows';
import type { SegmentedRowProps } from '@/components/native-rows.types';
import { t } from '@/i18n';
import { coreTanks } from '@/lib/calculators';
import type { Units } from '@/models';
import { defaultCylinderOptions } from '@/models/cylinder-edit';
import { GF_RANGE, PROFILE_TOGGLES } from '@/models/settings';
import {
  UNIT_PRESET_OPTIONS,
  UNIT_ROWS,
  unitPreset,
  unitsForSystem,
  unitsSummary,
  type UnitPresetChoice,
} from '@/models/units';
import {
  useDefaultCylinderName,
  useGradientFactors,
  useProfileSeries,
  useSetDefaultCylinder,
  useSetGradientFactors,
  useSetProfileSeries,
  useSetUnits,
  useUnits,
} from '@/queries/settings';

/** Two units side by side, but not on iOS, whose segments would not say what they are of. */
const UnitRow: (props: SegmentedRowProps<string>) => ReactNode =
  Platform.OS === 'ios' ? MenuRow : SegmentedRow;

/**
 * A preset, or each quantity on its own. Custom stays chosen while the screen is open even
 * when the five happen to match a preset again, so its rows do not vanish under the finger.
 */
export function UnitsSection() {
  const units = useUnits();
  const setUnits = useSetUnits();
  const stored = unitPreset(units);
  const [custom, setCustom] = useState(stored === 'personalized');
  const shown: UnitPresetChoice = custom ? 'personalized' : stored;
  const each = shown === 'personalized';

  const choose = (preset: UnitPresetChoice) => {
    setCustom(preset === 'personalized');
    // The current units are where a custom choice starts from.
    if (preset !== 'personalized') {
      setUnits(unitsForSystem(preset));
    }
  };

  return (
    <Section
      title={t('settingsScreen.units')}
      footer={
        each
          ? t('settingsScreen.unitsEach')
          : `${unitsSummary(units)} ${t('settingsScreen.unitsCustom')}`
      }>
      <SegmentedRow
        label={t('settingsScreen.measurements')}
        labelHidden
        options={UNIT_PRESET_OPTIONS}
        value={shown}
        onChange={choose}
      />
      {each
        ? UNIT_ROWS.map((row) => (
            <UnitRow
              key={row.key}
              label={row.label}
              options={row.options}
              value={units[row.key]}
              onChange={(value) => setUnits({ [row.key]: value } as Partial<Units>)}
            />
          ))
        : null}
    </Section>
  );
}

/** Buehlmann gradient factors, in percent, the profile ceiling is computed with. */
export function DecompressionSection() {
  const { gfLow, gfHigh } = useGradientFactors();
  const setGradientFactors = useSetGradientFactors();
  return (
    <Section
      title={t('settingsScreen.decompression')}
      footer={t('settings.footer.decompression')}>
      <StepperRow
        label={`${t('plannerSettings.label.gfLow')}  ${gfLow}%`}
        value={gfLow}
        {...GF_RANGE}
        onChange={(percent) => setGradientFactors({ gfLow: percent })}
      />
      <StepperRow
        label={`${t('plannerSettings.label.gfHigh')}  ${gfHigh}%`}
        value={gfHigh}
        {...GF_RANGE}
        onChange={(percent) => setGradientFactors({ gfHigh: percent })}
      />
    </Section>
  );
}

/**
 * What the profile draws. Display only: the core computes every series for every plot
 * regardless, so none costs a recompute.
 */
export function ProfileSection() {
  const profile = useProfileSeries();
  const setProfile = useSetProfileSeries();
  return (
    <Section title={t('common.profile')} footer={t('settings.footer.profile')}>
      {PROFILE_TOGGLES.map((toggle) => (
        <SwitchRow
          key={toggle.key}
          label={toggle.label}
          value={profile[toggle.key]}
          onChange={(on) => setProfile({ [toggle.key]: on })}
        />
      ))}
    </Section>
  );
}

/** The cylinder type new dives start with, "None" first, then the core's tank table. */
export function NewDivesSection() {
  const units = useUnits();
  const name = useDefaultCylinderName();
  const setDefaultCylinder = useSetDefaultCylinder();
  const options = useMemo(() => defaultCylinderOptions(coreTanks(), units), [units]);
  return (
    <Section title={t('settingsScreen.newDives')} footer={t('settings.footer.newDives')}>
      <MenuRow
        label={t('settingsScreen.defaultCylinder')}
        value={name}
        shown={options.find((option) => option.value === name)?.label ?? name}
        options={options}
        onChange={setDefaultCylinder}
      />
    </Section>
  );
}

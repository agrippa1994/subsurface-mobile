// AI-generated (Claude)
// The planner's settings screen, minus the rendering: PLANNER_SETTING_SECTIONS as it stands
// for the settings the diver has.
import { t } from '@/i18n';
import { altitudeAt, surfacePressureAt } from '@/lib/calculators';
import type { PlanDecoMode } from '@/models';
import {
  PLANNER_SETTING_SECTIONS,
  snapToStep,
  SURFACE_PRESSURE_RANGE,
  type PlannerSetting,
  type PlannerSettingSection,
  type StepperSetting,
} from '@/models/planner-settings';
import { unitStepper } from '@/models/unit-stepper';

import { usePlanner } from './use-planner';

const ALTITUDE = unitStepper('depth', {
  m: { min: 0, max: 3000, step: 50 },
  ft: { min: 0, max: 9750, step: 150 },
});

export function usePlannerSettingsScreen() {
  const { planner, setPlanner, restorePlanner, units, gf } = usePlanner();

  const sections: (Omit<PlannerSettingSection, 'footer'> & { footer?: string })[] = PLANNER_SETTING_SECTIONS.map((section) => ({
    ...section,
    footer: typeof section.footer === 'function' ? section.footer(planner) : section.footer,
    settings: section.settings.filter((setting) => setting.visible?.(planner) ?? true),
  })).filter((section) => section.settings.length > 0);

  const altitude = ALTITUDE.value(altitudeAt(planner.surfacePressureMbar), units);

  return {
    planner,
    sections,
    stepperValue: (setting: StepperSetting) => setting.value(planner, units, gf),
    stepperLabel: (setting: StepperSetting) =>
      `${setting.label}  ${setting.format(setting.value(planner, units, gf), units)}`,
    stepperRange: (setting: StepperSetting) => setting.range(units),
    setStepper: (setting: StepperSetting, value: number) =>
      setPlanner(setting.patch(snapToStep(value, setting.range(units)), units)),
    toggleValue: (setting: Extract<PlannerSetting, { kind: 'toggle' }>) =>
      planner[setting.key] === true,
    setToggle: (setting: Extract<PlannerSetting, { kind: 'toggle' }>, value: boolean) =>
      setPlanner({ [setting.key]: value }),
    setDecoMode: (decoMode: PlanDecoMode) => setPlanner({ decoMode }),
    surfacePressureRange: SURFACE_PRESSURE_RANGE,
    surfacePressureLabel: `${t('toolsScreen.surfacePressure')}  ${planner.surfacePressureMbar} mbar`,
    setSurfacePressure: (surfacePressureMbar: number) => setPlanner({ surfacePressureMbar }),
    altitude,
    altitudeRange: ALTITUDE.range(units),
    altitudeLabel: `${t('common.altitude')}  ${ALTITUDE.format(altitude, units)}`,
    setAltitude: (value: number) =>
      setPlanner({ surfacePressureMbar: surfacePressureAt(ALTITUDE.raw(value, units)) }),
    restore: restorePlanner,
  };
}

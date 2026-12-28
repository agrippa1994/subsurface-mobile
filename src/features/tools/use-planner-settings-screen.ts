// AI-generated (Claude)
// The planner's settings screen, minus the rendering: PLANNER_SETTING_SECTIONS as it stands
// for the settings the diver has.
import { t } from '@/i18n';
import { altitudeAt, surfacePressureAt } from '@/lib/calculators';
import type { PlanDecoMode } from '@/models';
import { PLANNER_ALTITUDE } from '@/models/altitude';
import {
  PLANNER_SETTING_SECTIONS,
  snapToStep,
  SURFACE_PRESSURE_RANGE,
  type StepperSetting,
  type ToggleSetting,
} from '@/models/planner-settings';

import { usePlanner } from './use-planner';

export function usePlannerSettingsScreen() {
  const { planner, setPlanner, restorePlanner, units, gf } = usePlanner();

  const sections = PLANNER_SETTING_SECTIONS.map((section) => ({
    ...section,
    footer: section.footer?.(planner),
    settings: section.settings.filter((setting) => setting.visible?.(planner) ?? true),
  })).filter((section) => section.settings.length > 0);

  const altitude = PLANNER_ALTITUDE.value(altitudeAt(planner.surfacePressureMbar), units);

  return {
    planner,
    sections,
    stepperValue: (setting: StepperSetting) => setting.value(planner, units, gf),
    stepperLabel: (setting: StepperSetting) =>
      `${t(`plannerSettings.label.${setting.key}`)}  ${setting.format(setting.value(planner, units, gf), units)}`,
    stepperRange: (setting: StepperSetting) => setting.range(units),
    setStepper: (setting: StepperSetting, value: number) =>
      setPlanner(setting.patch(snapToStep(value, setting.range(units)), units)),
    toggleValue: (setting: ToggleSetting) => planner[setting.key] === true,
    setToggle: (setting: ToggleSetting, value: boolean) => setPlanner({ [setting.key]: value }),
    setDecoMode: (decoMode: PlanDecoMode) => setPlanner({ decoMode }),
    surfacePressureRange: SURFACE_PRESSURE_RANGE,
    surfacePressureLabel: `${t('toolsScreen.surfacePressure')}  ${planner.surfacePressureMbar} mbar`,
    setSurfacePressure: (surfacePressureMbar: number) => setPlanner({ surfacePressureMbar }),
    altitude,
    altitudeRange: PLANNER_ALTITUDE.range(units),
    altitudeLabel: `${t('common.altitude')}  ${PLANNER_ALTITUDE.format(altitude, units)}`,
    setAltitude: (value: number) =>
      setPlanner({ surfacePressureMbar: surfacePressureAt(PLANNER_ALTITUDE.raw(value, units)) }),
    restore: restorePlanner,
  };
}

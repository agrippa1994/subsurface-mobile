// AI-generated (Claude)
// The planner's settings, Android variant: PLANNER_SETTING_SECTIONS in Compose.
import {
  M3ActionRow,
  M3Screen,
  M3Section,
  M3SegmentedRow,
  M3StepperRow,
  M3SwitchRow,
} from '@/components/material/list';
import { usePlannerSettingsScreen } from './use-planner-settings-screen';
import { DECO_MODE_OPTIONS } from '@/models/planner-settings';
import { t } from '@/i18n';

export function PlannerSettingsScreen() {
  const screen = usePlannerSettingsScreen();

  return (
    <M3Screen>
      <M3Section title={t('plannerScreen.decoModel')}>
        <M3SegmentedRow
          options={DECO_MODE_OPTIONS}
          value={screen.planner.decoMode}
          onChange={screen.setDecoMode}
        />
      </M3Section>

      {screen.sections.map((section) => (
        <M3Section key={section.title} title={section.title} footer={section.footer}>
          {section.settings.map((setting) =>
            setting.kind === 'toggle' ? (
              <M3SwitchRow
                key={setting.key}
                label={setting.label}
                value={screen.toggleValue(setting)}
                onChange={(value) => screen.setToggle(setting, value)}
              />
            ) : (
              <M3StepperRow
                key={setting.key}
                label={screen.stepperLabel(setting)}
                value={screen.stepperValue(setting)}
                {...screen.stepperRange(setting)}
                onChange={(value) => screen.setStepper(setting, value)}
              />
            ),
          )}
        </M3Section>
      ))}

      <M3Section title={t('common.altitude')}>
        <M3StepperRow
          label={screen.altitudeLabel}
          value={screen.altitude}
          {...screen.altitudeRange}
          onChange={screen.setAltitude}
        />
        <M3StepperRow
          label={`${t('toolsScreen.surfacePressure')}  ${screen.planner.surfacePressureMbar} mbar`}
          value={screen.planner.surfacePressureMbar}
          min={689}
          max={1100}
          step={1}
          onChange={screen.setSurfacePressure}
        />
      </M3Section>

      <M3Section>
        <M3ActionRow label={t('plannerSettings.restoreDefaults')} destructive onPress={screen.restore} />
      </M3Section>
    </M3Screen>
  );
}

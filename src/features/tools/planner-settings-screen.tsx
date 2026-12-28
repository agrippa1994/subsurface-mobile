// AI-generated (Claude)
// The planner's settings: PLANNER_SETTING_SECTIONS as rows, with the deco model before them
// and the altitude after.
import {
  ActionRow,
  NativeForm,
  Section,
  SegmentedRow,
  StepperRow,
  SwitchRow,
} from '@/components/native-rows';
import { t } from '@/i18n';
import { DECO_MODE_OPTIONS } from '@/models/planner-settings';

import { usePlannerSettingsScreen } from './use-planner-settings-screen';

export function PlannerSettingsScreen() {
  const screen = usePlannerSettingsScreen();
  return (
    <NativeForm>
      <Section title={t('plannerScreen.decoModel')}>
        <SegmentedRow
          label={t('plannerSettings.model')}
          labelHidden
          options={DECO_MODE_OPTIONS}
          value={screen.planner.decoMode}
          onChange={screen.setDecoMode}
        />
      </Section>

      {screen.sections.map((section) => (
        <Section
          key={section.key}
          title={t(`plannerSettings.section.${section.key}`)}
          footer={section.footer}>
          {section.settings.map((setting) =>
            setting.kind === 'toggle' ? (
              <SwitchRow
                key={setting.key}
                label={t(`plannerSettings.label.${setting.key}`)}
                value={screen.toggleValue(setting)}
                onChange={(value) => screen.setToggle(setting, value)}
              />
            ) : (
              <StepperRow
                key={setting.key}
                label={screen.stepperLabel(setting)}
                value={screen.stepperValue(setting)}
                {...screen.stepperRange(setting)}
                onChange={(value) => screen.setStepper(setting, value)}
              />
            ),
          )}
        </Section>
      ))}

      <Section title={t('common.altitude')}>
        <StepperRow
          label={screen.altitudeLabel}
          value={screen.altitude}
          {...screen.altitudeRange}
          onChange={screen.setAltitude}
        />
        <StepperRow
          label={screen.surfacePressureLabel}
          value={screen.planner.surfacePressureMbar}
          {...screen.surfacePressureRange}
          onChange={screen.setSurfacePressure}
        />
      </Section>

      <Section>
        <ActionRow label={t('plannerSettings.restoreDefaults')} destructive onPress={screen.restore} />
      </Section>
    </NativeForm>
  );
}

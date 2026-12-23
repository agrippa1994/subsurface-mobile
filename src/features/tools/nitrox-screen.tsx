// AI-generated (Claude)
// Nitrox calculator, iOS variant: a native Form. The numbers are the core's -
// see src/models/nitrox.ts and `nitroxPlan` in cpp/bindings/nitrox.cpp.
import { Form, Host, LabeledContent, Picker, Section, Stepper, Text } from '@expo/ui/swift-ui';
import { foregroundStyle, monospacedDigit, pickerStyle, tag } from '@expo/ui/swift-ui/modifiers';

import { useNitroxScreen } from './use-nitrox-screen';
import { useTheme } from '@/hooks/use-theme';
import { calculatorDisclaimer } from '@/models/disclaimer';
import {
  O2_RANGE,
  PO2_OPTIONS,
  WATER_OPTIONS,
  type NitroxFigure,
  type Water,
} from '@/models/nitrox';
import { t } from '@/i18n';

// Keyed by place: at a max pO2 of 1.6 the working and contingency MOD read the same.
function Figures({ figures }: { figures: readonly NitroxFigure[] }) {
  return figures.map(({ label, value }, index) => (
    <LabeledContent key={index} label={label}>
      <Text modifiers={[monospacedDigit()]}>{value}</Text>
    </LabeledContent>
  ));
}

export function NitroxScreen() {
  const screen = useNitroxScreen();
  const theme = useTheme();
  const { input, figures } = screen;

  return (
    <Host style={{ flex: 1 }} useViewportSizeMeasurement>
      <Form>
        <Section title={t('common.dive')} footer={<Text>{calculatorDisclaimer()}</Text>}>
          <Stepper
            label={screen.depthTitle}
            value={screen.depth}
            min={screen.depthRange.min}
            max={screen.depthRange.max}
            step={screen.depthRange.step}
            onValueChange={screen.setDepth}
          />
          <Picker
            label={t('common.water')}
            selection={input.water}
            onSelectionChange={(value: string) => screen.setWater(value as Water)}
            modifiers={[pickerStyle('segmented')]}
          >
            {WATER_OPTIONS.map((option) => (
              <Text key={option.value} modifiers={[tag(option.value)]}>
                {option.label}
              </Text>
            ))}
          </Picker>
        </Section>

        <Section title={t('toolsScreen.gas')}>
          <Stepper
            label={screen.mixTitle}
            value={input.o2Percent}
            min={O2_RANGE.min}
            max={O2_RANGE.max}
            step={O2_RANGE.step}
            onValueChange={screen.setO2Percent}
          />
          <Picker
            label={t('nitrox.maxPo2')}
            selection={input.maxPo2Mbar}
            onSelectionChange={(value: number) => screen.setMaxPo2Mbar(value)}
            modifiers={[pickerStyle('segmented')]}
          >
            {PO2_OPTIONS.map((option) => (
              <Text key={option.value} modifiers={[tag(option.value)]}>
                {option.label}
              </Text>
            ))}
          </Picker>
        </Section>

        {figures ? (
          <>
            <Section title={t('nitrox.depthLimits')} footer={<Text>{figures.limitsNote}</Text>}>
              <Figures figures={figures.limits} />
              {figures.warning ? (
                <Text
                  modifiers={[
                    foregroundStyle(
                      figures.warning.level === 'danger' ? theme.danger : theme.warning,
                    ),
                  ]}
                >
                  {figures.warning.text}
                </Text>
              ) : null}
            </Section>

            <Section title={figures.ndlTitle} footer={<Text>{screen.ndlNote}</Text>}>
              <Figures figures={figures.ndls} />
              <Text modifiers={[foregroundStyle({ type: 'hierarchical', style: 'secondary' })]}>
                {figures.comparison}
              </Text>
            </Section>
          </>
        ) : (
          <Section title={t('toolsScreen.result')}>
            <Text>{screen.error}</Text>
          </Section>
        )}
      </Form>
    </Host>
  );
}

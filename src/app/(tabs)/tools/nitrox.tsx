// AI-generated (Claude)
// Nitrox calculator, portable fallback (web). Android has nitrox.android.tsx. iOS
// renders a native Form instead - see nitrox.ios.tsx.
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { FormSection, OptionField } from '@/components/form';
import { StepperRow as Stepper } from '@/components/stepper-row';
import { Spacing } from '@/constants/theme';
import { useNitroxScreen } from '@/features/tools/use-nitrox-screen';
import { useTheme } from '@/hooks/use-theme';
import { calculatorDisclaimer } from '@/models/disclaimer';
import { O2_RANGE, PO2_OPTIONS, WATER_OPTIONS } from '@/models/nitrox';
import { t } from '@/i18n';

export default function NitroxScreen() {
  const screen = useNitroxScreen();
  const theme = useTheme();
  const { input, figures } = screen;

  return (
    <ScrollView
      style={{ backgroundColor: theme.background }}
      contentContainerStyle={styles.content}
      contentInsetAdjustmentBehavior="automatic"
    >
      <FormSection title={t('ui.dive')} footer={calculatorDisclaimer()}>
        <Stepper
          label={screen.depthTitle}
          value={screen.depth}
          min={screen.depthRange.min}
          max={screen.depthRange.max}
          step={screen.depthRange.step}
          onChange={screen.setDepth}
        />
        <OptionField options={WATER_OPTIONS} value={input.water} onChange={screen.setWater} />
      </FormSection>

      <FormSection title={t('ui.gas')}>
        <Stepper
          label={screen.mixTitle}
          value={input.o2Percent}
          min={O2_RANGE.min}
          max={O2_RANGE.max}
          step={O2_RANGE.step}
          onChange={screen.setO2Percent}
        />
        <Text style={[styles.label, { color: theme.textSecondary }]}>{t('toolsScreen.maxPo2Bar')}</Text>
        <OptionField
          options={PO2_OPTIONS}
          value={input.maxPo2Mbar}
          onChange={screen.setMaxPo2Mbar}
        />
      </FormSection>

      {figures ? (
        <>
          <FormSection title={t('ui.depthLimits')} footer={figures.limitsNote}>
            {figures.limits.map((figure, index) => (
              <Row key={index} {...figure} />
            ))}
            {figures.warning ? (
              <Text style={{ color: figures.warning.level === 'danger' ? theme.danger : theme.warning }}>
                {figures.warning.text}
              </Text>
            ) : null}
          </FormSection>

          <FormSection title={figures.ndlTitle} footer={screen.ndlNote}>
            {figures.ndls.map((figure, index) => (
              <Row key={index} {...figure} />
            ))}
            <Text style={{ color: theme.textSecondary }}>{figures.comparison}</Text>
          </FormSection>
        </>
      ) : (
        <FormSection title={t('ui.result')}>
          <Text style={{ color: theme.text }}>
            {screen.error}
          </Text>
        </FormSection>
      )}
    </ScrollView>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  const theme = useTheme();
  return (
    <View style={styles.row} accessible accessibilityLabel={`${label}, ${value}`}>
      <Text style={[styles.rowLabel, { color: theme.text }]}>{label}</Text>
      <Text style={[styles.rowValue, { color: theme.textSecondary }]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: Spacing.three,
    paddingBottom: Spacing.six,
    gap: Spacing.four,
  },
  label: {
    fontSize: 13,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.three,
  },
  rowLabel: {
    flexShrink: 1,
    fontSize: 17,
  },
  rowValue: {
    fontSize: 17,
    fontVariant: ['tabular-nums'],
  },
});

// AI-generated (Claude)
// The gas calculator: the legacy calculator's table with a live answer in place of its
// Calculate button. The depths are the core's, see src/models/gas-calculator.ts and `gasInfo`
// in cpp/bindings/planner.cpp.
import {
  NativeForm,
  NoteRow,
  Section,
  SegmentedRow,
  StepperRow,
  SwitchRow,
  ValueRow,
} from '@/components/native-rows';
import { t } from '@/i18n';
import { calculatorDisclaimer } from '@/models/disclaimer';
import { WATER_OPTIONS } from '@/models/planner';

import { MixRows } from './mix-rows';
import { useGasCalculatorScreen } from './use-gas-calculator-screen';

const ROW_TONES = { working: undefined, contingency: 'caution', beyond: 'danger' } as const;

export function GasCalculatorScreen() {
  const screen = useGasCalculatorScreen();
  const { input } = screen;
  return (
    <NativeForm>
      <Section title={t('toolsScreen.gas')} footer={calculatorDisclaimer()}>
        <MixRows mix={input} onChange={screen.setMix} />
        <SegmentedRow
          label={t('common.water')}
          options={WATER_OPTIONS}
          value={input.water}
          onChange={screen.setWater}
        />
        <SwitchRow
          label={t('plannerSettings.label.o2Narcotic')}
          value={screen.o2Narcotic}
          onChange={screen.setO2Narcotic}
        />
        {screen.hypoxic ? <NoteRow tone="danger" text={screen.hypoxic} /> : null}
      </Section>

      {screen.error ? (
        <Section title={t('toolsScreen.result')}>
          <NoteRow text={screen.error} />
        </Section>
      ) : (
        <Section title={`pO₂ · MOD · ${screen.narcoticLabel}`} footer={t('gasCalculator.footer')}>
          {screen.rows.map((row) => (
            <ValueRow
              key={row.key}
              inline
              label={row.po2}
              value={`${row.mod}  ·  ${row.narcotic}`}
              tone={ROW_TONES[row.level]}
            />
          ))}
        </Section>
      )}

      <Section
        title={t('toolsScreen.bestMix')}
        footer={t('toolsScreen.bestMixFooter', { po2: screen.bottomPo2Text })}>
        <StepperRow
          label={`${t('units.quantity.depth')}  ${screen.bestDepthLabel}`}
          value={screen.bestDepth}
          {...screen.bestDepthRange}
          onChange={screen.setBestDepth}
        />
        {screen.bestMix ? (
          <ValueRow inline label={t('toolsScreen.bestMix')} value={screen.bestMix} />
        ) : null}
      </Section>
    </NativeForm>
  );
}

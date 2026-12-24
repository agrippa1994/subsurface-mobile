// AI-generated (Claude)
// The nitrox calculator. The numbers are the core's: see src/models/nitrox.ts and
// `nitroxPlan` in cpp/bindings/nitrox.cpp.
import {
  NativeForm,
  NoteRow,
  Section,
  SegmentedRow,
  StepperRow,
  ValueRow,
} from '@/components/native-rows';
import { t } from '@/i18n';
import { calculatorDisclaimer } from '@/models/disclaimer';
import { O2_RANGE, PO2_OPTIONS, type NitroxFigure } from '@/models/nitrox';
import { WATER_OPTIONS } from '@/models/planner';

import { useNitroxScreen } from './use-nitrox-screen';

// Keyed by place: at a max pO2 of 1.6 the working and contingency MOD read the same.
function Figures({ figures }: { figures: readonly NitroxFigure[] }) {
  return figures.map((figure, index) => <ValueRow key={index} inline {...figure} />);
}

export function NitroxScreen() {
  const screen = useNitroxScreen();
  const { input, figures } = screen;
  return (
    <NativeForm>
      <Section title={t('common.dive')} footer={calculatorDisclaimer()}>
        <StepperRow
          label={screen.depthTitle}
          value={screen.depth}
          {...screen.depthRange}
          onChange={screen.setDepth}
        />
        <SegmentedRow
          label={t('common.water')}
          options={WATER_OPTIONS}
          value={input.water}
          onChange={screen.setWater}
        />
      </Section>

      <Section title={t('toolsScreen.gas')}>
        <StepperRow
          label={screen.mixTitle}
          value={input.o2Percent}
          {...O2_RANGE}
          onChange={screen.setO2Percent}
        />
        <SegmentedRow
          label={t('nitrox.maxPo2')}
          options={PO2_OPTIONS}
          value={input.maxPo2Mbar}
          onChange={screen.setMaxPo2Mbar}
        />
      </Section>

      {figures ? (
        <>
          <Section title={t('nitrox.depthLimits')} footer={figures.limitsNote}>
            <Figures figures={figures.limits} />
            {figures.warning ? <NoteRow tone={figures.warning.level} text={figures.warning.text} /> : null}
          </Section>

          <Section title={figures.ndlTitle} footer={screen.ndlNote}>
            <Figures figures={figures.ndls} />
            <NoteRow tone="secondary" text={figures.comparison} />
          </Section>
        </>
      ) : (
        <Section title={t('toolsScreen.result')}>
          <NoteRow text={screen.error} />
        </Section>
      )}
    </NativeForm>
  );
}

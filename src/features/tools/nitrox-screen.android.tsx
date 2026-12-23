// AI-generated (Claude)
// Nitrox calculator, Android variant, in Compose. The numbers are the core's - see
// src/models/nitrox.ts and `nitroxPlan` in cpp/bindings/nitrox.cpp.
import { useMaterialColors } from '@expo/ui/jetpack-compose';

import {
  M3Note,
  M3Screen,
  M3Section,
  M3SegmentedRow,
  M3StepperRow,
  M3ValueRow,
} from '@/components/material/list';
import { useNitroxScreen } from './use-nitrox-screen';
import { useTheme } from '@/hooks/use-theme';
import { calculatorDisclaimer } from '@/models/disclaimer';
import { O2_RANGE, PO2_OPTIONS, WATER_OPTIONS } from '@/models/nitrox';
import { t } from '@/i18n';

export function NitroxScreen() {
  const screen = useNitroxScreen();
  const theme = useTheme();
  const palette = useMaterialColors();
  const { input, figures } = screen;

  return (
    <M3Screen>
      <M3Section title={t('common.dive')} footer={calculatorDisclaimer()}>
        <M3StepperRow
          label={screen.depthTitle}
          value={screen.depth}
          min={screen.depthRange.min}
          max={screen.depthRange.max}
          step={screen.depthRange.step}
          onChange={screen.setDepth}
        />
        <M3SegmentedRow label={t('common.water')} options={WATER_OPTIONS} value={input.water} onChange={screen.setWater} />
      </M3Section>

      <M3Section title={t('toolsScreen.gas')}>
        <M3StepperRow
          label={screen.mixTitle}
          value={input.o2Percent}
          min={O2_RANGE.min}
          max={O2_RANGE.max}
          step={O2_RANGE.step}
          onChange={screen.setO2Percent}
        />
        <M3SegmentedRow
          label={t('nitrox.maxPo2')}
          options={PO2_OPTIONS}
          value={input.maxPo2Mbar}
          onChange={screen.setMaxPo2Mbar}
        />
      </M3Section>

      {figures ? (
        <>
          <M3Section title={t('nitrox.depthLimits')} footer={figures.limitsNote}>
            {figures.limits.map((figure, index) => (
              <M3ValueRow inline key={index} {...figure} />
            ))}
            {figures.warning ? (
              <M3Note color={figures.warning.level === 'danger' ? palette.error : theme.warning}>
                {figures.warning.text}
              </M3Note>
            ) : null}
          </M3Section>

          <M3Section title={figures.ndlTitle} footer={screen.ndlNote}>
            {figures.ndls.map((figure, index) => (
              <M3ValueRow inline key={index} {...figure} />
            ))}
            <M3Note color={palette.onSurfaceVariant}>{figures.comparison}</M3Note>
          </M3Section>
        </>
      ) : (
        <M3Section title={t('toolsScreen.result')}>
          <M3Note>{screen.error}</M3Note>
        </M3Section>
      )}
    </M3Screen>
  );
}

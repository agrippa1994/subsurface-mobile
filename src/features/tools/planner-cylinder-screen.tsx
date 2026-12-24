// AI-generated (Claude)
// One cylinder of the plan, in a sheet. The tanks are the core's table.
import { Stack } from 'expo-router';

import {
  ActionRow,
  MenuRow,
  NativeForm,
  NoteRow,
  Section,
  SegmentedRow,
  StepperRow,
} from '@/components/native-rows';
import { StatusView } from '@/components/status-view';
import { t } from '@/i18n';
import { gasName, mixOf } from '@/models/gas';

import { MixRows } from './mix-rows';
import { USE_OPTIONS, usePlannerCylinderScreen } from './use-planner-cylinder-screen';

export function PlannerCylinderScreen() {
  const screen = usePlannerCylinderScreen();
  const { cylinder } = screen;
  if (!cylinder) {
    return <StatusView kind="empty" title={t('plannerScreen.cylinderGone')} />;
  }
  return (
    <>
      <Stack.Screen options={{ title: gasName(mixOf(cylinder.o2Percent, cylinder.hePercent)) }} />
      <NativeForm>
        <Section title={t('plannerScreen.cylinder')}>
          <MenuRow
            label={t('common.type')}
            value={cylinder.tank}
            shown={cylinder.tank}
            options={screen.tankOptions}
            onChange={screen.setTank}
          />
          <StepperRow
            label={`${t('toolsScreen.filledTo')}  ${screen.fill} ${screen.fillUnit}`}
            value={screen.fill}
            {...screen.fillRange}
            onChange={screen.setFill}
          />
          {screen.showUse ? (
            <SegmentedRow
              label={t('plannerScreen.use')}
              options={USE_OPTIONS}
              value={cylinder.use}
              onChange={screen.setUse}
            />
          ) : null}
        </Section>

        <Section title={t('toolsScreen.gas')}>
          <MixRows mix={cylinder} onChange={screen.setMix} />
          {screen.bestLabel ? <ActionRow label={screen.bestLabel} onPress={screen.applyBest} /> : null}
        </Section>

        <Section>
          {screen.whyNeeded ? (
            <NoteRow tone="secondary" text={screen.whyNeeded} />
          ) : (
            <ActionRow label={t('common.removeCylinder')} destructive onPress={screen.remove} />
          )}
        </Section>
      </NativeForm>
    </>
  );
}

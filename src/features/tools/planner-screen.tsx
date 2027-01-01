// AI-generated (Claude)
// The dive planner. The result is pinned above a native form, so a change to the plan
// shows what it did without scrolling, and the controls never move. The figures are the
// core's, see src/models/planner.ts and modules/ssrf-core/src/core/api/planner.ts. In landscape the plan and
// the result sit side by side.
import { Stack } from 'expo-router';
import { View } from 'react-native';

import { HeaderActions } from '@/components/header-action';
import { NativeForm } from '@/components/native-rows';
import { PlanSummaryBar } from '@/components/plan-summary-bar';
import { t } from '@/i18n';
import { PlanEnding, PlanInputs, PlanResults, PlanWarnings } from './planner-sections';
import { usePlannerScreen } from './use-planner-screen';

export function PlannerScreen() {
  const screen = usePlannerScreen();
  const outcome = (
    <>
      <PlanWarnings screen={screen} />
      <PlanResults screen={screen} />
      <PlanEnding screen={screen} />
    </>
  );
  return (
    <>
      <Stack.Screen options={{ title: t('nav.divePlanner') }} />
      <HeaderActions
        actions={[
          {
            label: t('toolsScreen.addToLogbook'),
            icon: 'square.and.arrow.down',
            disabled: !screen.view?.canSave || screen.saving,
            onPress: screen.savePlan,
          },
          { label: t('nav.plannerSettings'), icon: 'gearshape', onPress: screen.openSettings },
        ]}
      />
      <View style={{ flex: 1, flexDirection: 'row' }}>
        {screen.twoPanes ? (
          <NativeForm key="inputs">
            <PlanInputs screen={screen} />
          </NativeForm>
        ) : null}
        <View style={{ flex: 1 }}>
          <PlanSummaryBar {...screen.summaryBar} />
          <NativeForm>
            {screen.twoPanes ? null : <PlanInputs screen={screen} />}
            {outcome}
          </NativeForm>
        </View>
      </View>
    </>
  );
}

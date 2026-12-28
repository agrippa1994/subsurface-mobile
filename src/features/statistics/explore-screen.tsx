// AI-generated (Claude)
// Useful questions and the way to a chart of one's own.
import { ActionRow, NativeForm, Section } from '@/components/native-rows';
import { t } from '@/i18n';

import { useExploreScreen } from './use-explore-screen';

export function ExploreScreen() {
  const screen = useExploreScreen();
  return (
    <NativeForm>
      <Section title={t('statsScreen.yourChart')}>
        {screen.last ? (
          <ActionRow
            icon="chart.xyaxis.line"
            label={screen.last.title}
            detail={screen.last.detail}
            opens
            onPress={screen.openLast}
          />
        ) : null}
        <ActionRow
          icon="slider.horizontal.3"
          label={t('statsScreen.buildOwn')}
          detail={t('statsScreen.buildOwnDetail')}
          opens
          onPress={screen.build}
        />
      </Section>
      <Section title={t('statsScreen.questions')}>
        {screen.presets.map((preset) => (
          <ActionRow
            key={preset.key}
            icon={preset.icon}
            label={t(`stats.preset.${preset.key}.title`)}
            detail={t(`stats.preset.${preset.key}.detail`)}
            opens
            onPress={() => screen.openPreset(preset)}
          />
        ))}
      </Section>
    </NativeForm>
  );
}

// AI-generated (Claude)
// The dive profile, given the whole screen: on a phone while it is held in
// landscape, on a tablet from the button on the chart. A tablet in landscape is not
// a request for anything, and neither is a window dragged wider.
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { LandscapeModal } from '@/components/landscape-modal';
import { ProfileChart, type ProfileChartProps } from '@/components/profile-chart';
import { SymbolView } from '@/components/symbol';
import { Spacing } from '@/constants/theme';
import { IS_TABLET } from '@/hooks/use-adaptive-layout';
import { useLandscapeCapable } from '@/hooks/use-landscape';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/i18n';

/**
 * Vertical space the chart's own chrome takes: the scrubber readout above it and
 * the legend plus footnote below. Subtracted from the measured height so the
 * canvas fills what is actually left, since ProfileChart is told a height rather
 * than flexing into one.
 */
const CHROME_HEIGHT = 96;

export type ProfileFullscreenProps = Omit<ProfileChartProps, 'height'> & {
  /** Named above the chart, since the modal covers the navigation bar. */
  title: string;
  /** Beside the title: the dive computer picker, on a dive with several. */
  accessory?: React.ReactNode;
  /** Changing it starts the chart afresh, as when the computer changes. */
  chartKey?: React.Key;
  /** Tablet only: whether the button on the chart has opened it. */
  expanded: boolean;
  onClose: () => void;
};

export function ProfileFullscreen({
  title,
  accessory,
  chartKey,
  expanded,
  onClose,
  ...chart
}: ProfileFullscreenProps) {
  const landscape = useLandscapeCapable();
  const theme = useTheme();
  const [available, setAvailable] = useState(0);

  return (
    <LandscapeModal
      visible={IS_TABLET ? expanded : landscape}
      onClose={IS_TABLET ? onClose : undefined}
    >
      <View style={styles.titleLine}>
        <Text style={[styles.title, { color: theme.textSecondary }]} numberOfLines={1}>
          {title}
        </Text>
        {accessory}
        {IS_TABLET ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('profile.closeFullScreen')}
            hitSlop={Spacing.two}
            onPress={onClose}
          >
            <SymbolView name="xmark.circle.fill" size={30} tintColor={theme.textSecondary} />
          </Pressable>
        ) : null}
      </View>
      <View style={styles.body} onLayout={(event) => setAvailable(event.nativeEvent.layout.height)}>
        {available > 0 ? (
          <ProfileChart
            key={chartKey}
            {...chart}
            height={Math.max(160, available - CHROME_HEIGHT - (chart.markers?.length ? 38 : 0))}
          />
        ) : null}
      </View>
    </LandscapeModal>
  );
}

const styles = StyleSheet.create({
  titleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  title: {
    flex: 1,
    fontSize: 12,
    paddingTop: Spacing.one,
  },
  body: {
    flex: 1,
    justifyContent: 'center',
  },
});

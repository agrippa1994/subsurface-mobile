// AI-generated (Claude)
// The dive profile, given the whole screen: on a phone while it is held in
// landscape, on a tablet from the button on the chart. A tablet in landscape is not
// a request for anything, and neither is a window dragged wider.
//
// It is a modal rather than another route: the native tab bar belongs to the
// (tabs) layout and cannot be hidden from a screen pushed inside it, and a
// profile sharing the screen with a tab bar is not full screen. A modal is its
// own window, so the chart gets everything.
//
// Being its own window is also why the two providers below are repeated here.
// A React Native modal is a separate native view hierarchy: gestures need a
// GestureHandlerRootView inside it, and the safe area insets have to be measured
// there rather than inherited from the portrait window behind it.
import { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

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
    <Modal
      visible={IS_TABLET ? expanded : landscape}
      animationType="fade"
      transparent={false}
      statusBarTranslucent
      // Without these the modal itself stays portrait while the window rotates.
      supportedOrientations={['portrait', 'landscape-left', 'landscape-right']}
      // On a phone rotating back is the only way out, and the OS handles that, so
      // the Android back button does nothing there.
      onRequestClose={IS_TABLET ? onClose : () => {}}>
      <SafeAreaProvider>
        <GestureHandlerRootView style={{ flex: 1, backgroundColor: theme.background }}>
          <SafeAreaView style={styles.safe} edges={['top', 'bottom', 'left', 'right']}>
            <View style={styles.titleLine}>
              <Text style={[styles.title, { color: theme.textSecondary }]} numberOfLines={1}>
                {title}
              </Text>
              {accessory}
              {IS_TABLET ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('ui.closeFullScreenProfile')}
                  hitSlop={Spacing.two}
                  onPress={onClose}>
                  <SymbolView name="xmark.circle.fill" size={30} tintColor={theme.textSecondary} />
                </Pressable>
              ) : null}
            </View>
            <View
              style={styles.body}
              onLayout={(event) => setAvailable(event.nativeEvent.layout.height)}>
              {available > 0 ? (
                <ProfileChart key={chartKey} {...chart} height={Math.max(160, available - CHROME_HEIGHT - (chart.markers?.length ? 38 : 0))} />
              ) : null}
            </View>
          </SafeAreaView>
        </GestureHandlerRootView>
      </SafeAreaProvider>
    </Modal>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    paddingHorizontal: Spacing.three,
  },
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

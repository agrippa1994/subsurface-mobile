// AI-generated (Claude)
// The whole screen for one chart, while a phone is held in landscape or a tablet asks for it,
// iOS variant. The Android variant is landscape-modal.android.tsx.
//
// The native tab bar belongs to the (tabs) layout and cannot be hidden from a screen inside
// it, and a chart sharing the screen with a tab bar is not full screen. So the chart is drawn
// over all of it, in the root layout. A modal would do as well, were it not for what opens over
// the chart, the menu with the dive computers or a photo: React Native closes a modal by telling
// its view controller to dismiss, and UIKit then closes the menu alone. The modal stayed, empty,
// and the app was black until it was killed.
import { useLayoutEffect, type ReactNode } from 'react';
import { StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { cover } from '@/components/cover-host';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export type LandscapeModalProps = {
  visible: boolean;
  /**
   * The back button on Android. Left out on a phone: rotating back is the only way out, and
   * the OS handles that.
   */
  onClose?: () => void;
  children: ReactNode;
};

export function LandscapeModal({ visible, children }: LandscapeModalProps) {
  const theme = useTheme();

  useLayoutEffect(() => {
    if (visible) {
      cover.set(
        <SafeAreaView style={[styles.cover, { backgroundColor: theme.background }]}>
          {children}
        </SafeAreaView>,
      );
    }
  });
  useLayoutEffect(() => (visible ? () => cover.set(null) : undefined), [visible]);

  return null;
}

const styles = StyleSheet.create({
  cover: { ...StyleSheet.absoluteFill, paddingHorizontal: Spacing.three },
});

// AI-generated (Claude)
// The whole screen for one chart, Android variant: a modal, which is its own window.
//
// Being its own window is also why the two providers below are repeated here.
// A React Native modal is a separate native view hierarchy: gestures need a
// GestureHandlerRootView inside it, and the safe area insets have to be measured
// there rather than inherited from the portrait window behind it.
import { Modal, StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

import type { LandscapeModalProps } from './landscape-modal';

export function LandscapeModal({ visible, onClose, children }: LandscapeModalProps) {
  const theme = useTheme();
  return (
    <Modal visible={visible} animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      <SafeAreaProvider>
        <GestureHandlerRootView style={[styles.fill, { backgroundColor: theme.background }]}>
          <SafeAreaView style={[styles.fill, styles.sides]}>{children}</SafeAreaView>
        </GestureHandlerRootView>
      </SafeAreaProvider>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  sides: { paddingHorizontal: Spacing.three },
});

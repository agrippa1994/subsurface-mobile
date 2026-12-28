// AI-generated (Claude)
// The page of a form: it scrolls, and the field that is typed in stays above the keyboard.
import { useHeaderHeight } from 'expo-router/react-navigation';
import type { ComponentProps, ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet } from 'react-native';

import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export function FormPage(props: ComponentProps<typeof ScrollView>) {
  const theme = useTheme();
  return (
    <AboveKeyboard>
      <ScrollView
        style={{ backgroundColor: theme.background }}
        contentContainerStyle={styles.content}
        contentInsetAdjustmentBehavior="automatic"
        automaticallyAdjustKeyboardInsets
        // Taps in a sheet over the page go through here, also while its keyboard is open.
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        {...props}
      />
    </AboveKeyboard>
  );
}

/**
 * Ends what scrolls where the keyboard begins, on Android: the app is drawn edge to edge, and
 * there the system no longer makes the window smaller for the keyboard. On iOS the scroll view
 * does it itself (`automaticallyAdjustKeyboardInsets`).
 */
export function AboveKeyboard({ children }: { children: ReactNode }) {
  const headerHeight = useHeaderHeight();
  return Platform.OS === 'android' ? (
    <KeyboardAvoidingView
      behavior="padding"
      // The view knows where it stands in its screen, but not that the header is above it.
      keyboardVerticalOffset={headerHeight}
      style={{ flex: 1 }}>
      {children}
    </KeyboardAvoidingView>
  ) : (
    children
  );
}

const styles = StyleSheet.create({
  content: { padding: Spacing.three, gap: Spacing.four, paddingBottom: Spacing.six },
});

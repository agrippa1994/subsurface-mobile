// AI-generated (Claude)
// A sheet over the screen that needs an answer: a title bar with its actions, and under it
// what the sheet is for. A modal and not a pushed screen, so that the screen behind it keeps
// its unsaved state.
import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Platform, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView, type Edges } from 'react-native-safe-area-context';

import { TextButton, type TextButtonProps } from '@/components/text-button';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

// On Android a page sheet covers the whole screen, status bar and all; on iOS it starts below.
const EDGES: Edges = { top: Platform.OS === 'ios' ? 'off' : 'additive', bottom: 'maximum' };

export function Sheet({
  visible = true,
  title,
  left,
  right,
  onClose,
  children,
}: {
  visible?: boolean;
  /** Left out where it is too long for the bar and stands below it. */
  title?: string;
  left?: TextButtonProps;
  right?: TextButtonProps;
  /** The sheet was swiped down on iOS, or the back button was pressed on Android. */
  onClose: () => void;
  children: ReactNode;
}) {
  const theme = useTheme();
  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      {/* Android makes no window smaller for the keyboard, see form-page.tsx. */}
      <KeyboardAvoidingView
        enabled={Platform.OS === 'android'}
        behavior="padding"
        style={[styles.fill, { backgroundColor: theme.background }]}
      >
        <SafeAreaView edges={EDGES} style={styles.page}>
          <View style={styles.bar}>
            {left ? <TextButton {...left} /> : null}
            {title ? (
              <Text
                accessibilityRole="header"
                style={[styles.title, left ? styles.centered : null, { color: theme.text }]}
              >
                {title}
              </Text>
            ) : null}
            {right ? <TextButton {...right} /> : null}
          </View>
          {children}
        </SafeAreaView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  page: {
    flex: 1,
    padding: Spacing.three,
    paddingTop: Spacing.two,
    gap: Spacing.two + Spacing.one,
  },
  bar: {
    flexDirection: 'row',
    // For text set so large in the system settings that it does not fit on one line.
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: Spacing.three,
  },
  title: { flexShrink: 1, fontSize: 17, fontWeight: '600' },
  centered: { marginHorizontal: 'auto', textAlign: 'center' },
});

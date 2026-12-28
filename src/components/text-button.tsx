// AI-generated (Claude)
// A button that is only text: the actions of a sheet, "Select all" above a list. What a screen
// is there for is an ActionButton.
import { Pressable, StyleSheet, Text } from 'react-native';

import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export type TextButtonProps = {
  label: string;
  /** At the far end: what pressing the button changes. */
  value?: string;
  disabled?: boolean;
  onPress: () => void;
};

export function TextButton({ label, value, disabled = false, onPress }: TextButtonProps) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.button, pressed && styles.pressed]}
    >
      <Text style={[styles.label, { color: disabled ? theme.textSecondary : theme.accent }]}>
        {label}
      </Text>
      {value ? <Text style={{ color: theme.text }}>{value}</Text> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
    // As high as a finger needs.
    minHeight: 44,
  },
  pressed: { opacity: 0.6 },
  label: { flexShrink: 1, fontSize: 17, fontWeight: '500' },
});

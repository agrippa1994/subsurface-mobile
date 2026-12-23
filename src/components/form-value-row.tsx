// AI-generated (Claude)
// A label with its value, for a form that shows a figure it does not edit. One for both
// platforms, beside the fields of form.tsx, which exports it.

import { StyleSheet, Text, View } from 'react-native';

import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export function FormValueRow({
  label,
  value,
  lines,
  selectable = false,
}: {
  label: string;
  /** Without one, there is no row. */
  value: string | null | undefined;
  /** Cuts a long value off after so many lines. */
  lines?: number;
  selectable?: boolean;
}) {
  const theme = useTheme();
  if (!value) {
    return null;
  }
  return (
    <View style={styles.row} accessible accessibilityLabel={`${label}: ${value}`}>
      <Text style={[styles.label, { color: theme.textSecondary }]}>{label}</Text>
      <Text
        style={[styles.value, { color: theme.text }]}
        numberOfLines={lines}
        selectable={selectable}
      >
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    gap: Spacing.three,
  },
  label: {
    fontSize: 15,
    flexShrink: 1,
  },
  value: {
    fontSize: 15,
    flexShrink: 1,
    textAlign: 'right',
  },
});

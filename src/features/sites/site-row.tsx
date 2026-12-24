// AI-generated (Claude)
// One site in the sheet over the map of the Sites tab: its name, where it is, and how many
// dives it has.
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { SiteRow } from '@/models/site-list';

export function SiteRowView({ row, onPress }: { row: SiteRow; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.row,
        pressed ? { backgroundColor: theme.backgroundSelected } : null,
      ]}
    >
      <View style={styles.main}>
        <Text style={[styles.title, { color: theme.text }]}>{row.title}</Text>
        <Text style={[styles.subtitle, { color: theme.textSecondary }]}>{row.subtitle}</Text>
      </View>
      <Text style={[styles.count, { color: theme.textSecondary }]}>{row.countText}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  main: {
    flex: 1,
    gap: Spacing.half,
  },
  title: {
    fontSize: 17,
  },
  subtitle: {
    fontSize: 13,
  },
  count: {
    fontSize: 13,
  },
});

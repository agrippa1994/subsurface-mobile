// AI-generated (Claude)
// An icon button for a header that HeaderActions does not draw: the top of a tablet's
// sidebar, and the way back out of a whole stack.
import { Pressable, StyleSheet } from 'react-native';

import { SymbolView } from '@/components/symbol';
import type { SFSymbol } from '@/constants/symbols';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export function HeaderIconButton({
  label,
  icon,
  onPress,
}: {
  label: string;
  icon: SFSymbol;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={Spacing.one}
      android_ripple={{ color: theme.backgroundSelected, borderless: true }}
      style={styles.button}>
      <SymbolView name={icon} size={24} tintColor={theme.accent} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.one,
  },
});

// AI-generated (Claude)
import { Platform, Pressable, StyleSheet, Text } from 'react-native';
import { SymbolView } from '@/components/symbol';
import { useTheme } from '@/hooks/use-theme';

/** A button in the width of its form: outlined, or filled for what the screen is there for. */
export function ActionButton({
  label,
  onPress,
  primary = false,
  add = false,
  destructive = false,
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  primary?: boolean;
  add?: boolean;
  destructive?: boolean;
  disabled?: boolean;
}) {
  const theme = useTheme();
  const tint = destructive ? theme.danger : theme.action;
  const color = primary ? theme.onAction : tint;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: primary ? tint : theme.background,
          borderColor: tint,
          opacity: disabled ? 0.4 : pressed ? 0.65 : 1,
        },
      ]}
    >
      {add && <SymbolView name="plus" size={19} tintColor={color} />}
      <Text style={[styles.label, { color }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 48,
    borderRadius: Platform.OS === 'android' ? 28 : 14,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  label: { fontSize: 16, fontWeight: '600', textAlign: 'center', flexShrink: 1 },
});

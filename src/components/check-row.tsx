// AI-generated (Claude)
// A row that can be ticked. Where several can be, each has a circle in front. With `single`,
// where one is chosen out of many, that one has a check mark at its end.
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';

import { SymbolView } from '@/components/symbol';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export function CheckRow({
  title,
  detail,
  checked,
  single = false,
  disabled = false,
  accessibilityLabel,
  titleStyle,
  style,
  onPress,
}: {
  title: string;
  detail?: string;
  checked: boolean;
  single?: boolean;
  /** Not on offer, because it is in already: a check mark stands in place of the circle. */
  disabled?: boolean;
  /** What a screen reader says, where that is not the title and the detail. */
  accessibilityLabel?: string;
  titleStyle?: StyleProp<TextStyle>;
  style?: StyleProp<ViewStyle>;
  onPress: () => void;
}) {
  const theme = useTheme();
  // A screen reader makes no pause at the end of a line.
  const spoken = [title, detail].filter(Boolean).join('\n').replace(/\n/g, ', ');
  return (
    <Pressable
      accessibilityRole={single ? 'button' : 'checkbox'}
      accessibilityState={single ? { selected: checked } : { checked }}
      accessibilityLabel={accessibilityLabel ?? spoken}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        checkRowStyles.row,
        single ? [styles.underlined, { borderBottomColor: theme.separator }] : null,
        pressed ? styles.pressed : null,
        style,
      ]}
    >
      {single ? null : (
        <SymbolView
          name={disabled ? 'checkmark' : checked ? 'checkmark.circle.fill' : 'circle'}
          size={22}
          tintColor={checked ? theme.accent : theme.textSecondary}
        />
      )}
      <View style={checkRowStyles.text}>
        <Text
          style={[
            checkRowStyles.title,
            { color: disabled ? theme.textSecondary : theme.text },
            titleStyle,
          ]}
        >
          {title}
        </Text>
        {detail ? (
          <Text style={[checkRowStyles.detail, { color: theme.textSecondary }]}>{detail}</Text>
        ) : null}
      </View>
      {single && checked ? (
        <SymbolView name="checkmark" size={18} tintColor={theme.accent} />
      ) : null}
    </Pressable>
  );
}

/** The row's layout, for the loading skeleton that stands in for it. */
export const checkRowStyles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    minHeight: 44,
    paddingVertical: Spacing.two,
  },
  text: { flex: 1, gap: Spacing.half },
  title: { fontSize: 17 },
  detail: { fontSize: 13 },
});

const styles = StyleSheet.create({
  underlined: { borderBottomWidth: StyleSheet.hairlineWidth },
  pressed: { opacity: 0.6 },
});

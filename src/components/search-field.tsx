// AI-generated (Claude)
// A search field for where no navigation bar can host the native one: the sidebar
// of the Dives tab, the sheet over the Sites map, and the sheets with a list to pick from.
import { Pressable, StyleSheet, TextInput, View, type TextInputProps } from 'react-native';

import { SymbolView } from '@/components/symbol';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/i18n';

const ICON = 17;

export function SearchField({
  value,
  onChangeText,
  placeholder,
  autoCapitalize = 'none',
  onFocus,
  tint,
}: {
  value: string;
  onChangeText: (text: string) => void;
  placeholder: string;
  autoCapitalize?: TextInputProps['autoCapitalize'];
  onFocus?: () => void;
  /** The field's fill, where the default would not stand out from what is behind it. */
  tint?: string;
}) {
  const theme = useTheme();
  return (
    <View style={[styles.field, { backgroundColor: tint ?? theme.backgroundElement }]}>
      <TextInput
        style={[styles.input, { color: theme.text }]}
        value={value}
        onChangeText={onChangeText}
        onFocus={onFocus}
        placeholder={placeholder}
        placeholderTextColor={theme.textSecondary}
        autoCapitalize={autoCapitalize}
        autoCorrect={false}
        returnKeyType="search"
        accessibilityLabel={placeholder}
      />
      {/* Lies over the input, so that a tap on it reaches the input. */}
      <View pointerEvents="none" style={styles.icon}>
        <SymbolView name="magnifyingglass" size={ICON} tintColor={theme.textSecondary} />
      </View>
      {value !== '' ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('common.clearSearch')}
          hitSlop={Spacing.two}
          onPress={() => onChangeText('')}>
          <SymbolView name="xmark.circle.fill" size={17} tintColor={theme.textSecondary} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    minHeight: 44,
    paddingRight: Spacing.three,
    borderRadius: 22,
    borderCurve: 'continuous',
  },
  input: {
    flex: 1,
    fontSize: 17,
    paddingVertical: Spacing.one,
    paddingLeft: Spacing.three + ICON + Spacing.two,
  },
  icon: { position: 'absolute', left: Spacing.three },
});

// AI-generated (Claude)
// The pieces the packing screens are made of.
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, TextInput, View, type TextProps } from 'react-native';

import { SymbolView } from '@/components/symbol';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/i18n';
import type words from '@/i18n/locales/en/tools';
import type { Packing } from '@/models/packing';
import type { EditorTarget } from './destination';

export const tr = (k: keyof typeof words.packing) => t(`tools.packing.${k}`);

/** Opens one of the packing screens, which are one route. Without a mode, a list. */
export function useOpenPacking() {
  const router = useRouter();
  return (mode?: EditorTarget['mode'], id?: string) =>
    router.push({
      pathname: '/tools/packing',
      params: { ...(mode ? { mode } : {}), ...(id ? { id } : {}) },
    });
}

export function Title({ children }: { children: string }) {
  const theme = useTheme();
  return <Text style={[styles.title, { color: theme.textSecondary }]}>{children}</Text>;
}

/** Text in the size of the rows, or `small` and in the second colour. */
export function Label({ small = false, style, ...props }: TextProps & { small?: boolean }) {
  const theme = useTheme();
  return (
    <Text
      style={[
        small ? styles.small : styles.label,
        { color: small ? theme.textSecondary : theme.text },
        style,
      ]}
      {...props}
    />
  );
}

export function TextLink({ label, onPress }: { label: string; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={styles.link}>
      <Text style={[styles.linkText, { color: theme.action }]}>{label}</Text>
    </Pressable>
  );
}

/** Leads somewhere, or is a checkbox if it says whether it is `checked`. */
export function Row({
  label,
  detail,
  checked,
  strike = false,
  onPress,
}: {
  label: string;
  detail?: string;
  checked?: boolean;
  /** Crosses out a checked row: it is done, not chosen. */
  strike?: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityLabel={[label, detail].filter(Boolean).join(', ')}
      accessibilityRole={checked === undefined ? 'button' : 'checkbox'}
      accessibilityState={{ checked }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.line,
        styles.row,
        { backgroundColor: pressed ? theme.backgroundSelected : theme.backgroundElement },
      ]}
    >
      {checked !== undefined && (
        <SymbolView
          name={checked ? 'checkmark.circle.fill' : 'circle'}
          size={25}
          tintColor={checked ? theme.action : theme.textSecondary}
        />
      )}
      <Label
        style={[
          styles.fill,
          checked && { color: theme.textSecondary },
          checked && strike && styles.struck,
        ]}
      >
        {label}
      </Label>
      {!!detail && <Label small>{detail}</Label>}
      {checked === undefined && (
        <SymbolView name="chevron.right" size={16} tintColor={theme.textSecondary} />
      )}
    </Pressable>
  );
}

export function Field({
  name,
  value,
  onChangeText,
}: {
  name: 'tripName' | 'templateName' | 'section' | 'paste' | 'search';
  value: string;
  onChangeText: (value: string) => void;
}) {
  const theme = useTheme();
  const multiline = name === 'paste';
  return (
    <TextInput
      accessibilityLabel={tr(name)}
      placeholder={tr(name)}
      placeholderTextColor={theme.textSecondary}
      value={value}
      onChangeText={onChangeText}
      multiline={multiline}
      style={[
        styles.field,
        multiline && styles.multiline,
        { color: theme.text, backgroundColor: theme.backgroundElement },
      ]}
    />
  );
}

/** How much of a list is packed. */
export function Meter({ list }: { list: Packing }) {
  const theme = useTheme();
  const packed = list.lines.filter((line) => line.packed).length;
  const percent = list.lines.length ? (packed / list.lines.length) * 100 : 0;
  return (
    <View style={[styles.meter, { backgroundColor: theme.backgroundSelected }]}>
      <View style={[styles.meter, { width: `${percent}%`, backgroundColor: theme.action }]} />
    </View>
  );
}

export const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  spread: { justifyContent: 'space-between' },
  stack: { gap: 10 },
  fill: { flex: 1 },
  title: { fontWeight: '600', fontSize: 16, marginTop: 12 },
  label: { fontSize: 17 },
  small: { fontSize: 15 },
  strong: { fontWeight: '600' },
  struck: { textDecorationLine: 'line-through' },
  link: { minHeight: 44, justifyContent: 'center' },
  linkText: { fontWeight: '600', fontSize: 16 },
  row: { paddingHorizontal: 14, paddingVertical: 12, minHeight: 54, borderRadius: 14 },
  field: {
    borderRadius: 12,
    padding: 13,
    fontSize: 17,
    minHeight: 48,
    maxHeight: 210,
    textAlignVertical: 'top',
  },
  multiline: { minHeight: 105 },
  meter: { height: 6, borderRadius: 4, overflow: 'hidden' },
  list: { padding: 16, paddingBottom: 120, gap: 8 },
});

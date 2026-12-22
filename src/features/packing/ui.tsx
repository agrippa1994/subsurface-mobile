import { Text, TextInput, Pressable, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SymbolView } from '@/components/symbol';
import { useTheme } from '@/hooks/use-theme';
import type { Packing } from '@/models/packing';
import type words from '@/i18n/locales/en/tools';
import { t } from '@/i18n';
import type { EditorTarget } from './destination';
export const tr = (k: keyof typeof words.packing) => t(`tools.packing.${k}`);

export function usePackingUi(selecting = false) {
  const theme = useTheme();
  const router = useRouter();
  const open = (mode?: EditorTarget['mode'], id?: string) =>
    router.push({
      pathname: '/tools/packing',
      params: { ...(mode ? { mode } : {}), ...(id ? { id } : {}) },
    });
  const title = (label: string) => (
    <Text style={{ color: theme.textSecondary, fontWeight: '600', fontSize: 16, marginTop: 12 }}>
      {label}
    </Text>
  );
  const horizontal = { flexDirection: 'row', alignItems: 'center', gap: 12 } as const;
  const gap = { gap: 10 };
  const textStyle = { fontSize: 17, color: theme.text };
  const small = { fontSize: 15, color: theme.textSecondary };
  const link = (label: string, onPress: () => void) => (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={{ minHeight: 44, justifyContent: 'center' }}
    >
      <Text style={{ fontWeight: '600', color: theme.action, fontSize: 16 }}>{label}</Text>
    </Pressable>
  );
  const row = (label: string, onPress: () => void, checked?: boolean, detail?: string) => (
    <Pressable
      accessibilityLabel={[label, detail].filter(Boolean).join(', ')}
      accessibilityRole={checked === undefined ? 'button' : 'checkbox'}
      accessibilityState={{ checked }}
      onPress={onPress}
      style={({ pressed }) => ({
        ...horizontal,
        paddingHorizontal: 14,
        paddingVertical: 12,
        minHeight: 54,
        borderRadius: 14,
        backgroundColor: pressed ? theme.backgroundSelected : theme.backgroundElement,
      })}
    >
      {checked !== undefined && (
        <SymbolView
          name={checked ? 'checkmark.circle.fill' : 'circle'}
          size={25}
          tintColor={checked ? theme.action : theme.textSecondary}
        />
      )}
      <Text
        style={{
          ...textStyle,
          flex: 1,
          color: checked ? theme.textSecondary : theme.text,
          textDecorationLine: checked && !selecting ? 'line-through' : 'none',
        }}
      >
        {label}
      </Text>
      {!!detail && <Text style={small}>{detail}</Text>}
      {checked === undefined && (
        <SymbolView name="chevron.right" size={16} tintColor={theme.textSecondary} />
      )}
    </Pressable>
  );
  const field = (
    k: 'tripName' | 'templateName' | 'section' | 'paste' | 'search',
    value: string,
    onChangeText: (v: string) => void,
  ) => (
    <TextInput
      accessibilityLabel={tr(k)}
      placeholder={tr(k)}
      placeholderTextColor={theme.textSecondary}
      value={value}
      onChangeText={onChangeText}
      multiline={k === 'paste'}
      style={{
        color: theme.text,
        backgroundColor: theme.backgroundElement,
        borderRadius: 12,
        padding: 13,
        fontSize: 17,
        minHeight: k === 'paste' ? 105 : 48,
        maxHeight: 210,
        textAlignVertical: 'top',
      }}
    />
  );
  function meter(list: Packing) {
    const percent = list.lines.length
      ? (list.lines.filter((l) => l.packed).length / list.lines.length) * 100
      : 0;
    return (
      <View
        style={{
          height: 6,
          backgroundColor: theme.backgroundSelected,
          borderRadius: 4,
          overflow: 'hidden',
        }}
      >
        <View style={{ width: `${percent}%`, height: 6, backgroundColor: theme.action }} />
      </View>
    );
  }

  return { theme, open, title, horizontal, gap, textStyle, small, link, row, field, meter };
}

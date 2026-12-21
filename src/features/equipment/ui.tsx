// AI-generated (Claude)
// Building blocks shared by the equipment screens.
import {
  ActionSheetIOS,
  Alert,
  Image,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { File, Paths } from 'expo-file-system';
import { SymbolView, type SFSymbol } from '@/components/symbol';
import { useTheme } from '@/hooks/use-theme';
import type { Equipment } from '@/lib/portable';
import { currentLanguage, t } from '@/i18n';
import { day } from '@/models/equipment';

export function choose(title: string, options: { label: string; run: () => void }[]) {
  const cancel = t('common.cancel');
  if (Platform.OS === 'ios') {
    ActionSheetIOS.showActionSheetWithOptions(
      {
        title,
        options: [...options.map((o) => o.label), cancel],
        cancelButtonIndex: options.length,
      },
      (i) => options[i]?.run(),
    );
  } else
    Alert.alert(title, undefined, [
      ...options.map((o) => ({ text: o.label, onPress: o.run })),
      { text: cancel, style: 'cancel' },
    ]);
}
/** The scrolling page every equipment screen but the dive picker sits in. */
export function Page({ children }: { children: React.ReactNode }) {
  const theme = useTheme();
  return (
    <ScrollView
      automaticallyAdjustKeyboardInsets
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      contentInsetAdjustmentBehavior="automatic"
      style={{ backgroundColor: theme.background }}
      contentContainerStyle={{ padding: 16, gap: 24, paddingBottom: 100 }}
    >
      {children}
    </ScrollView>
  );
}

export function statusLabel(item: Equipment): string {
  return t(`gear.status.${item.status ?? 'owned'}`);
}

/** Category, make and model, and status: the line under an item's name. */
export function describe(item: Equipment): string {
  return [
    item.category,
    [item.manufacturer, item.model].filter(Boolean).join(' '),
    statusLabel(item),
  ]
    .filter(Boolean)
    .join(' · ');
}

/** A calendar date, as stored (YYYY-MM-DD), in the reader's format. */
export function dateLabel(iso?: string): string | undefined {
  return iso
    ? new Date(iso).toLocaleDateString(currentLanguage() === 'de' ? 'de-DE' : 'en-GB', {
        timeZone: 'UTC',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      })
    : undefined;
}

export function diveDateLabel(seconds: number): string {
  return dateLabel(day(seconds))!;
}

export const photoPaths = (i: Equipment) =>
  i.files?.filter((f) => f.startsWith('attachments/equipment/')) ?? [];
export const receiptPaths = (i: Equipment) =>
  i.files?.filter((f) => f.startsWith('attachments/receipts/')) ?? [];

export function showError(error: unknown) {
  Alert.alert(t('gear.saveFailed'), error instanceof Error ? error.message : String(error));
}

export const local = (path: string) => new File(Paths.document, 'logbook', path).uri;

export function Entry({
  name,
  detail,
  icon,
  photo,
  onPress,
  selected,
  warning,
}: {
  name: string;
  detail?: string;
  icon?: SFSymbol;
  photo?: string;
  onPress: () => void;
  selected?: boolean;
  warning?: string;
}) {
  const t = useTheme();
  return (
    <Pressable
      accessibilityRole={selected === undefined ? 'button' : 'checkbox'}
      accessibilityState={{ checked: selected }}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        gap: 12,
        alignItems: 'center',
        minHeight: 52,
        opacity: pressed ? 0.55 : 1,
      })}
    >
      {photo ? (
        <Image source={{ uri: local(photo) }} style={{ width: 50, height: 50, borderRadius: 12 }} />
      ) : icon ? (
        <View
          style={{
            width: 46,
            height: 46,
            backgroundColor: selected ? t.accent : t.background,
            borderRadius: 12,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <SymbolView name={icon} size={23} tintColor={selected ? t.background : t.accent} />
        </View>
      ) : null}
      <View style={{ flex: 1, gap: 3 }}>
        <Text style={{ fontWeight: '600', color: t.text, fontSize: 17 }}>{name}</Text>
        {detail ? <Text style={{ color: t.textSecondary, fontSize: 14 }}>{detail}</Text> : null}
        {warning ? (
          <Text
            style={{
              color: t.warning,
              fontWeight: '600',
              alignSelf: 'flex-start',
              backgroundColor: t.background,
              paddingHorizontal: 8,
              paddingVertical: 4,
              borderRadius: 8,
            }}
          >
            {warning}
          </Text>
        ) : null}
      </View>
      <SymbolView
        name={
          selected === undefined ? 'chevron.right' : selected ? 'checkmark.circle.fill' : 'circle'
        }
        size={selected === undefined ? 14 : 22}
        tintColor={selected ? t.accent : t.textSecondary}
      />
    </Pressable>
  );
}

export function Photos({
  item,
  files = {},
  remove,
}: {
  item: Equipment;
  files?: Record<string, string>;
  remove?: (path: string) => void;
}) {
  const paths = photoPaths(item);
  if (!paths.length) return null;
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ gap: 10 }}
    >
      {paths.map((path, index) => (
        <View key={path}>
          <Image
            accessible
            accessibilityLabel={item.name + ' · ' + (index + 1)}
            source={{ uri: files[path] ?? local(path) }}
            resizeMode={remove ? 'cover' : 'contain'}
            style={{ width: remove ? 136 : 270, height: remove ? 136 : 210, borderRadius: 16 }}
          />
          {remove ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('gear.photo.remove')}
              onPress={() => remove(path)}
              hitSlop={8}
              style={{
                position: 'absolute',
                right: 6,
                top: 6,
                backgroundColor: '#000a',
                borderRadius: 18,
                padding: 7,
              }}
            >
              <SymbolView name="minus.circle" tintColor="white" size={20} />
            </Pressable>
          ) : null}
        </View>
      ))}
    </ScrollView>
  );
}

export function Fact({ label, value }: { label: string; value?: string }) {
  const t = useTheme();
  if (!value) return null;
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'baseline',
        gap: 12,
        justifyContent: 'space-between',
      }}
    >
      <Text style={{ color: t.textSecondary, fontSize: 15, flexShrink: 1 }}>{label}</Text>
      <Text selectable style={{ color: t.text, fontSize: 16, textAlign: 'right', flexShrink: 1 }}>
        {value}
      </Text>
    </View>
  );
}
export function Metrics({ stats }: { stats: [string, string][] }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: 8 }}>
      {stats.map(([value, label]) => (
        <View key={label} style={{ flex: 1, gap: 4, alignItems: 'center' }}>
          <Text
            style={{
              color: t.accent,
              fontSize: 23,
              fontWeight: '600',
              fontVariant: ['tabular-nums'],
            }}
          >
            {value}
          </Text>
          <Text style={{ fontSize: 13, textAlign: 'center', color: t.textSecondary }}>{label}</Text>
        </View>
      ))}
    </View>
  );
}

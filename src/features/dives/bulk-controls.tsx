// AI-generated (Claude)
import { Pressable, Text } from 'react-native';
import { t } from '@/i18n';
import { useTheme } from '@/hooks/use-theme';
import type { BulkField } from '@/models/bulk-review';
export function Row({
  label,
  value,
  onPress,
}: {
  label: string;
  value?: string;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: value === '✓' }}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        minHeight: 48,
        minWidth: 48,
        paddingHorizontal: 10,
        gap: 8,
        justifyContent: 'space-between',
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <Text style={{ color: theme.accent, fontSize: 16, flexShrink: 1 }}>{label}</Text>
      {!!value && <Text style={{ color: theme.text }}>{value}</Text>}
    </Pressable>
  );
}

export function fieldLabels(): Record<BulkField, string> {
  return {
    buddy: t('dive.field.buddy'),
    diveguide: t('dive.field.divemaster'),
    suit: t('dive.field.suit'),
    rating: t('dive.field.rating'),
    siteUuid: t('bulk.site'),
    addTags: t('bulk.addTags'),
    removeTags: t('bulk.removeTags'),
    addGear: t('bulk.addGear'),
    removeGear: t('bulk.removeGear'),
    number: t('bulk.number'),
    when: t('bulk.time'),
  };
}

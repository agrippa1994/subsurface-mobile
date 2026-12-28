// AI-generated (Claude)
// Tools, Equipment: the inventory, its configurations and the way into bulk
// assignment.

import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useRouter } from 'expo-router';

import { ActionButton } from '@/components/action-button';
import { SymbolView } from '@/components/symbol';
import { HeaderAction } from '@/components/header-action';
import { FormSection as Section } from '@/components/form';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/i18n';
import type { EquipmentBook } from '@/lib/equipment-book';
import { isInactive, usage } from '@/models/equipment';
import type { GearIndex } from '@/models/gear';
import { equipmentHref } from './destination';
import { attachmentsOf } from '@/models/attachments';
import { Entry, describe } from './ui';

type Group = 'active' | 'due' | 'archive';

export function Inventory({ book, index }: { book: EquipmentBook; index: GearIndex }) {
  const router = useRouter();
  const theme = useTheme();
  const [group, setGroup] = useState<Group>('active');
  const rows = book.items.map((item) => ({
    item,
    due: usage(item, index).due,
    inactive: isInactive(item),
  }));
  const dueCount = rows.filter((r) => !r.inactive && r.due).length;
  const visible = rows
    .filter((r) =>
      group === 'archive' ? r.inactive : !r.inactive && (group === 'active' || r.due),
    )
    .sort((a, b) => a.item.name.localeCompare(b.item.name));
  const names = new Map(book.items.map((i) => [i.id, i.name]));
  const create = () => router.push(equipmentHref({ kind: 'create' }));

  return (
    <>
      <HeaderAction icon="plus" label={t('gear.add')} onPress={create} />
      {book.items.length > 0 && (
        <View style={{ flexDirection: 'row', gap: 6 }}>
          {(['active', 'due', 'archive'] as const).map((key) => {
            const selected = key === group;
            const count =
              key === 'due'
                ? dueCount
                : rows.filter((r) => r.inactive === (key === 'archive')).length;
            const color =
              key === 'due' && count ? theme.warning : selected ? theme.accent : theme.text;
            return (
              <Pressable
                key={key}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                onPress={() => setGroup(key)}
                style={({ pressed }) => ({
                  flex: 1,
                  alignItems: 'center',
                  paddingVertical: 12,
                  gap: 4,
                  borderRadius: 16,
                  backgroundColor: selected ? theme.backgroundSelected : theme.backgroundElement,
                  borderWidth: 1,
                  borderColor: selected ? theme.accent : 'transparent',
                  opacity: pressed ? 0.6 : 1,
                })}
              >
                <Text style={{ color, fontSize: 24, fontWeight: '700' }}>{count}</Text>
                <Text style={{ color, fontSize: 13, textAlign: 'center' }}>
                  {key === 'due' ? t('gear.serviceDue') : t(`gear.filter.${key}`)}
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}
      <Section title={t('gear.inventory')}>
        {visible.map(({ item, due }) => (
          <Entry
            key={item.id}
            name={item.name}
            detail={describe(item)}
            icon="bag.fill"
            photo={attachmentsOf(item, 'photo')[0]}
            warning={due && group !== 'archive' ? t('gear.serviceDue') : undefined}
            onPress={() => router.push(equipmentHref({ kind: 'detail', id: item.id }))}
          />
        ))}
        {!visible.length && (
          <View style={{ alignItems: 'center', padding: 16, gap: 12 }}>
            <SymbolView
              name={group === 'due' ? 'checkmark.circle.fill' : 'bag.fill'}
              size={42}
              tintColor={theme.accent}
            />
            <Text
              style={{
                color: theme.textSecondary,
                fontSize: 16,
                lineHeight: 22,
                textAlign: 'center',
              }}
            >
              {t(`gear.empty.${group}`)}
            </Text>
          </View>
        )}
        {group === 'active' && <ActionButton primary add label={t('gear.add')} onPress={create} />}
      </Section>
      <Section title={`${t('gear.configurations')} · ${book.configurations.length}`}>
        {book.configurations.map((c) => (
          <Entry
            key={c.id}
            name={c.name}
            icon="suitcase"
            detail={c.itemIds.map((id) => names.get(id) ?? t('gear.unknown')).join(', ')}
            onPress={() => router.push(equipmentHref({ kind: 'configuration', id: c.id }))}
          />
        ))}
        <ActionButton
          add
          label={t('gear.newConfiguration')}
          onPress={() => router.push(equipmentHref({ kind: 'configuration' }))}
        />
      </Section>
      {book.items.length > 0 && (
        <Section>
          <Entry
            icon="calendar"
            name={t('gear.assign.entry')}
            detail={t('gear.assign.entryDetail')}
            onPress={() => router.push(equipmentHref({ kind: 'bulk' }))}
          />
        </Section>
      )}
    </>
  );
}

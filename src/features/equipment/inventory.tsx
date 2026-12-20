// AI-generated (Claude)
// Tools, Equipment: the inventory, its configurations and the way into bulk
// assignment.

import { useState } from 'react';
import { Text } from 'react-native';
import { useRouter } from 'expo-router';

import { HeaderAction } from '@/components/header-action';
import { OptionField, FormSection as Section, FormButtonRow as Row } from '@/components/form';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/i18n';
import type { EquipmentBook } from '@/lib/logbook-file';
import { isInactive, usage } from '@/models/equipment';
import type { GearIndex } from '@/models/gear';
import { equipmentHref } from './data';
import { Entry, describe, photoPaths } from './ui';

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
    .filter((r) => (group === 'archive' ? r.inactive : !r.inactive && (group === 'active' || r.due)))
    .sort((a, b) => a.item.name.localeCompare(b.item.name));
  const names = new Map(book.items.map((i) => [i.id, i.name]));
  const create = () => router.push(equipmentHref({ kind: 'create' }));

  return (
    <>
      <HeaderAction icon="plus" label={t('gear.add')} onPress={create} />
      {book.items.length > 0 && (
        <OptionField
          value={group}
          options={[
            { value: 'active', label: t('gear.filter.active') },
            { value: 'due', label: t('gear.filter.due', { count: dueCount }) },
            { value: 'archive', label: t('gear.filter.archive') },
          ]}
          onChange={setGroup}
        />
      )}
      <Section title={t('gear.inventory')}>
        {visible.map(({ item, due }) => (
          <Entry
            key={item.id}
            name={item.name}
            detail={describe(item)}
            icon="bag.fill"
            photo={photoPaths(item)[0]}
            warning={due && group !== 'archive' ? t('gear.serviceDue') : undefined}
            onPress={() => router.push(equipmentHref({ kind: 'detail', id: item.id }))}
          />
        ))}
        {!visible.length && (
          <Text style={{ color: theme.textSecondary, fontSize: 16 }}>
            {t(`gear.empty.${group}`)}
          </Text>
        )}
        {group === 'active' && <Row label={t('gear.add')} onPress={create} />}
      </Section>
      <Section title={t('gear.configurations')}>
        {book.configurations.map((c) => (
          <Entry
            key={c.id}
            name={c.name}
            icon="suitcase"
            detail={c.itemIds.map((id) => names.get(id) ?? t('gear.unknown')).join(', ')}
            onPress={() => router.push(equipmentHref({ kind: 'configuration', id: c.id }))}
          />
        ))}
        <Row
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

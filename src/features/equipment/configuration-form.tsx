// AI-generated (Claude)
// A named set of items. Applying it copies each item onto the dive on its own,
// so changing or deleting the configuration later leaves past dives alone.

import { useState } from 'react';
import { Alert } from 'react-native';
import { useRouter } from 'expo-router';
import { uuid } from 'expo';
import { useQueryClient } from '@tanstack/react-query';

import { HeaderAction } from '@/components/header-action';
import { FormSection as Section, FormField as Field } from '@/components/form';
import { t } from '@/i18n';
import { saveEquipment, type EquipmentBook } from '@/lib/logbook-file';
import type { Configuration } from '@/models/portable';
import { queryKeys } from '@/lib/query-keys';
import { equipmentHref } from './data';
import { Entry, describe, photoPaths, showError } from './ui';
import { GearAction } from './action';

export function ItemChoices({
  book,
  selected,
  toggle,
}: {
  book: EquipmentBook;
  selected: readonly string[];
  toggle: (id: string) => void;
}) {
  const router = useRouter();
  return (
    <Section title={`${t('gear.title')} · ${selected.length} / ${book.items.length}`}>
      {book.items.map((item) => (
        <Entry
          key={item.id}
          name={item.name}
          detail={describe(item)}
          photo={photoPaths(item)[0]}
          icon="bag.fill"
          selected={selected.includes(item.id)}
          onPress={() => toggle(item.id)}
        />
      ))}
      {!book.items.length && (
        <GearAction
          primary
          add
          label={t('gear.add')}
          onPress={() => router.push(equipmentHref({ kind: 'create' }))}
        />
      )}
    </Section>
  );
}

export function ConfigurationForm({
  book,
  configuration,
}: {
  book: EquipmentBook;
  /** Absent when creating. */
  configuration?: Configuration;
}) {
  const router = useRouter();
  const client = useQueryClient();
  const [base] = useState(book);
  const [draft, setDraft] = useState<Configuration>(
    () => configuration ?? { id: uuid.v4(), name: '', itemIds: [] },
  );
  const [busy, setBusy] = useState(false);

  const write = async (remove: boolean) => {
    if (busy) return;
    if (!remove && !draft.name.trim()) return Alert.alert(t('gear.nameRequired'));
    setBusy(true);
    try {
      const others = base.configurations.filter((c) => c.id !== draft.id);
      await saveEquipment(base, {
        items: base.items,
        configurations: remove ? others : [...others, draft],
      });
      await client.invalidateQueries({ queryKey: queryKeys.logData() });
      router.back();
    } catch (error) {
      setBusy(false);
      showError(error);
    }
  };

  const toggle = (id: string) =>
    setDraft((prev) => ({
      ...prev,
      itemIds: prev.itemIds.includes(id)
        ? prev.itemIds.filter((x) => x !== id)
        : [...prev.itemIds, id],
    }));

  return (
    <>
      <HeaderAction
        done
        disabled={busy || !draft.name.trim()}
        label={t('common.save')}
        onPress={() => write(false)}
      />
      <Section>
        <Field
          label={t('gear.name')}
          value={draft.name}
          onChangeText={(name) => setDraft({ ...draft, name })}
        />
      </Section>
      <ItemChoices book={base} selected={draft.itemIds} toggle={toggle} />
      {configuration && (
        <Section>
          <GearAction
            destructive
            label={t('gear.deleteConfiguration')}
            onPress={() =>
              Alert.alert(draft.name, t('gear.deleteConfirm'), [
                { text: t('common.cancel'), style: 'cancel' },
                { text: t('gear.delete'), style: 'destructive', onPress: () => write(true) },
              ])
            }
          />
        </Section>
      )}
    </>
  );
}

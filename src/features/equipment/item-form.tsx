// AI-generated (Claude)
// Creating and editing an item, and recording its service. Works on a copy of
// the inventory taken when the screen opened: saving refuses if the logbook
// changed underneath, rather than mixing two versions.

import { useState } from 'react';
import { ActivityIndicator, Alert, View, type KeyboardTypeOptions } from 'react-native';
import { useRouter } from 'expo-router';
import { uuid } from 'expo';
import type { File } from 'expo-file-system';

import { ActionButton } from '@/components/action-button';
import { HeaderAction } from '@/components/header-action';
import {
  FormSection as Section,
  FormField as Field,
  FormButtonRow as Row,
} from '@/components/form';
import { useDiscardQuestion } from '@/hooks/use-discard-question';
import { t } from '@/i18n';
import { alertFailure, choose } from '@/lib/alerts';
import { pickAttachment, type AttachmentSource } from '@/lib/pick-attachment';
import type { EquipmentBook } from '@/lib/equipment-book';
import { useSaveEquipment } from '@/queries/equipment';
import { statuses, type Attribute, type Equipment, type Service } from '@/models/inventory';
import { sameItem } from '@/models/inventory-changes';
import { attachmentsOf } from '@/models/attachments';
import { isoDay } from '@/models/date-format';
import { amountText } from './money';
import { Photos, statusLabel } from './ui';
import { StatusField } from './status-field';
import { EquipmentDate } from './equipment-date';


/** How each stored attribute is edited. Labels come from `gear.field.<key>`. */
const FIELD: Record<
  Attribute,
  { keyboard?: KeyboardTypeOptions; multiline?: boolean; capitalize?: 'characters' | 'sentences' }
> = {
  category: {},
  manufacturer: {},
  model: {},
  serial: { capitalize: 'characters' },
  purchase: {},
  price: { keyboard: 'decimal-pad' },
  currency: { capitalize: 'characters' },
  notes: { multiline: true },
  due: {},
  interval: { keyboard: 'number-pad' },
  suit: {},
  weight: {},
  cylinder: {},
};

const decimal = (value: string) => value.replace(',', '.');

function AttributeFields({
  keys,
  item,
  change,
}: {
  keys: Attribute[];
  item: Equipment;
  change: (item: Equipment) => void;
}) {
  return keys.map((key) => {
    if (key === 'purchase' || key === 'due') {
      return (
        <EquipmentDate
          optional
          key={key}
          label={t(`gear.field.${key}`)}
          value={item[key] ?? ''}
          onChange={(date) => {
            const next = { ...item };
            if (date) next[key] = date;
            else delete next[key];
            change(next);
          }}
        />
      );
    }
    return (
      <Field
        key={key}
        label={t(`gear.field.${key}`)}
        multiline={FIELD[key].multiline}
        keyboardType={FIELD[key].keyboard ?? 'default'}
        autoCapitalize={FIELD[key].capitalize ?? 'sentences'}
        value={key === 'price' ? amountText(item.price) : (item[key] ?? '')}
        onChangeText={(v) => change({ ...item, [key]: key === 'price' ? decimal(v) : v })}
      />
    );
  });
}

/** Reminders and history: on the full editor and on its own service screen. */
function ServiceFields({ item, change }: { item: Equipment; change: (item: Equipment) => void }) {
  const services = item.services ?? [];
  const update = (index: number, patch: Partial<Service>) =>
    change({
      ...item,
      services: services.map((row, i) => (i === index ? { ...row, ...patch } : row)),
    });
  return (
    <>
      <Section title={t('gear.section.reminders')}>
        <AttributeFields keys={['due', 'interval']} item={item} change={change} />
      </Section>
      <Section title={t('gear.section.history')}>
        {services.map((s, index) => (
          <View key={index} style={{ gap: 12 }}>
            <EquipmentDate
              label={t('gear.service.date')}
              value={s.date}
              onChange={(date) => update(index, { date })}
            />
            <Field
              label={t('gear.service.cost')}
              keyboardType="decimal-pad"
              value={amountText(s.cost)}
              onChangeText={(cost) => update(index, { cost: decimal(cost) })}
            />
            <Field
              label={t('gear.service.notes')}
              multiline
              value={s.notes}
              onChangeText={(notes) => update(index, { notes })}
            />
            <ActionButton
              destructive
              label={t('gear.service.remove')}
              onPress={() => change({ ...item, services: services.filter((_, i) => i !== index) })}
            />
          </View>
        ))}
        <ActionButton
          add
          label={t('gear.service.record')}
          onPress={() =>
            change({
              ...item,
              services: [...services, { date: isoDay(), cost: '', notes: '' }],
            })
          }
        />
      </Section>
    </>
  );
}

export function ItemForm({
  book,
  item: initial,
  mode,
}: {
  book: EquipmentBook;
  /** Absent when creating. */
  item?: Equipment;
  mode: 'create' | 'edit' | 'service';
}) {
  const router = useRouter();
  const saveEquipment = useSaveEquipment();
  const [base] = useState(book);
  const [original] = useState<Equipment>(() => initial ?? { id: uuid.v4(), name: '' });
  const [item, setItem] = useState(original);
  const [added, setAdded] = useState<Record<string, File>>({});
  const [busy, setBusy] = useState(false);
  const [defaultsOpen, setDefaultsOpen] = useState(!!(item.suit || item.weight || item.cylinder));
  const letGo = useDiscardQuestion({
    changed: !sameItem(item, original),
    saving: saveEquipment.isPending,
  });

  const save = async () => {
    if (busy) return;
    if (!item.name.trim()) return Alert.alert(t('gear.nameRequired'));
    setBusy(true);
    try {
      const items = [...base.items.filter((i) => i.id !== item.id), item];
      const { configurations } = base;
      await saveEquipment.mutateAsync({ base, items, configurations, added });
      letGo();
      router.back();
    } catch (error) {
      setBusy(false);
      alertFailure(t('gear.saveFailed'), error);
    }
  };

  const attach = async (source: AttachmentSource) => {
    if (busy) return;
    setBusy(true);
    try {
      const picked = await pickAttachment(source);
      if (!picked) return;
      setAdded((prev) => ({ ...prev, [picked.path]: picked.file }));
      setItem((prev) => ({ ...prev, files: [...(prev.files ?? []), picked.path] }));
    } catch (error) {
      alertFailure(t('gear.photo.failed'), error);
    } finally {
      setBusy(false);
    }
  };

  const detach = (path: string) => {
    setAdded(({ [path]: _, ...rest }) => rest);
    setItem((prev) => ({ ...prev, files: prev.files?.filter((f) => f !== path) }));
  };

  const header = (
    <HeaderAction
      done
      disabled={busy || !item.name.trim()}
      label={t('common.save')}
      onPress={save}
    />
  );

  if (mode === 'service')
    return (
      <>
        {header}
        <ServiceFields item={item} change={setItem} />
      </>
    );

  const previews = Object.fromEntries(Object.entries(added).map(([p, f]) => [p, f.uri]));
  return (
    <>
      {header}
      <Section>
        <Field
          label={t('common.name')}
          autoFocus={mode === 'create'}
          returnKeyType="done"
          value={item.name}
          onChangeText={(name) => setItem({ ...item, name })}
        />
        <Photos item={item} files={previews} remove={detach} />
        {busy ? (
          <ActivityIndicator />
        ) : (
          <ActionButton
            add
            label={t('gear.photo.add')}
            onPress={() =>
              choose(t('gear.photo.add'), [
                { label: t('gear.photo.library'), run: () => attach('photos') },
                { label: t('gear.photo.files'), run: () => attach('files') },
              ])
            }
          />
        )}
      </Section>
      <Section title={t('gear.section.details')}>
        <StatusField
          value={item.status ?? 'owned'}
          options={statuses.map((status) => ({
            value: status,
            label: statusLabel({ ...item, status }),
          }))}
          onChange={(status) => setItem({ ...item, status })}
        />
        <AttributeFields
          keys={['category', 'manufacturer', 'model', 'serial']}
          item={item}
          change={setItem}
        />
      </Section>
      <ServiceFields item={item} change={setItem} />
      <Section title={t('gear.section.purchase')}>
        <AttributeFields keys={['purchase', 'price', 'currency']} item={item} change={setItem} />
        {attachmentsOf(item, 'receipt').map((path, i) => (
          <Row
            key={path}
            label={t('gear.receipt.label', { number: i + 1 })}
            value={path.split('.').at(-1)?.toUpperCase()}
            destructive={!!added[path]}
            onPress={() => (added[path] ? detach(path) : undefined)}
          />
        ))}
        <ActionButton add label={t('gear.receipt.add')} onPress={() => attach('receipt')} />
      </Section>
      <Section title={t('gear.section.notes')}>
        <AttributeFields keys={['notes']} item={item} change={setItem} />
      </Section>
      <Section footer={defaultsOpen ? t('gear.section.defaultsFooter') : undefined}>
        <Row
          label={t('gear.section.defaults')}
          value={defaultsOpen ? '−' : '+'}
          onPress={() => setDefaultsOpen(!defaultsOpen)}
        />
        {defaultsOpen && (
          <AttributeFields keys={['suit', 'weight', 'cylinder']} item={item} change={setItem} />
        )}
      </Section>
    </>
  );
}

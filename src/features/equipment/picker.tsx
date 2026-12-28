// AI-generated (Claude)
// The Equipment section of the dive form: which items were worn on this dive.
// Works on item ids only; ordinary tags stay in their own field.

import { Alert, Text } from 'react-native';

import { ActionButton } from '@/components/action-button';
import { FormSection, FormButtonRow as Row } from '@/components/form';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/i18n';
import type { Equipment } from '@/models/inventory';
import { isInactive } from '@/models/equipment';
import {
  applyConfiguration,
  gearIds,
  gearTag,
  resolveDefaults,
  type DefaultField,
} from '@/models/gear';
import { attachmentsOf } from '@/models/attachments';
import { Entry, describe } from './ui';
import { useGear } from '@/queries/equipment';

export function GearPicker({
  ids,
  change,
  previousTags = [],
  applyDefaults,
}: {
  ids: readonly string[];
  change: (ids: string[]) => void;
  previousTags?: readonly string[];
  /**
   * Fills the dive fields these values settle. Called with the items just
   * added; the form decides which of its fields are still empty.
   */
  applyDefaults?: (values: Partial<Record<DefaultField, string>>) => void;
}) {
  const { data } = useGear();
  const theme = useTheme();
  if (!data) return null;
  const selected = new Set(ids);
  const previous = gearIds(previousTags);

  const add = (next: string[]) => {
    const added = data.items.filter((i) => next.includes(i.id) && !selected.has(i.id));
    change(next);
    if (!added.length || !applyDefaults) return;
    const { values, conflicts } = resolveDefaults(added);
    applyDefaults(values);
    if (conflicts.length)
      Alert.alert(
        t('gear.title'),
        t('gear.picker.conflict', {
          fields: conflicts.map((field) => t(`gear.field.${field}`)).join(', '),
        }),
      );
  };
  const visible = (item: Equipment) => selected.has(item.id) || !isInactive(item);
  const known = new Set(data.items.map((i) => i.id));

  return (
    <FormSection title={t('gear.title')}>
      {previous.some((id) => !selected.has(id)) && (
        <ActionButton
          label={t('gear.picker.previous')}
          onPress={() => add([...new Set([...ids, ...previous])])}
        />
      )}
      {data.configurations.map((c) => (
        <Row
          key={c.id}
          label={c.name}
          value="+"
          onPress={() => add(gearIds(applyConfiguration(ids.map(gearTag), c)))}
        />
      ))}
      {data.items.filter(visible).map((item) => (
        <Entry
          key={item.id}
          name={item.name}
          photo={attachmentsOf(item, 'photo')[0]}
          icon="bag.fill"
          detail={describe(item)}
          selected={selected.has(item.id)}
          onPress={() =>
            selected.has(item.id)
              ? change(ids.filter((id) => id !== item.id))
              : add([...ids, item.id])
          }
        />
      ))}
      {ids
        .filter((id) => !known.has(id))
        .map((id) => (
          <Text key={id} style={{ color: theme.textSecondary }}>
            {t('gear.unknown')} · …{id.slice(-8)}
          </Text>
        ))}
      {!data.items.length && (
        <Text style={{ color: theme.textSecondary }}>{t('gear.picker.hint')}</Text>
      )}
    </FormSection>
  );
}

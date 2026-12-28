// AI-generated (Claude)
// One item: photos, what the dives say about it, service and purchase.

import { Text, View } from 'react-native';
import { useRouter } from 'expo-router';

import { ActionButton } from '@/components/action-button';
import { HeaderAction } from '@/components/header-action';
import {
  FormSection as Section,
  FormButtonRow as Row,
  FormValueRow,
} from '@/components/form';
import { useTheme } from '@/hooks/use-theme';
import { formatDiveDate } from '@/models/date-format';
import { t } from '@/i18n';
import type { Equipment } from '@/models/inventory';
import { usage } from '@/models/equipment';
import type { GearIndex } from '@/models/gear';
import { formatHoursClock } from '@/models/duration';
import { equipmentHref } from './destination';
import { money } from './money';
import {
  Entry,
  Metrics,
  Photos,
  dateLabel,
  describe,
} from './ui';
import { alertFailure } from '@/lib/alerts';
import { attachmentFile } from '@/lib/attachments';
import { shareExisting } from '@/lib/share-file';
import { attachmentsOf } from '@/models/attachments';

export function ItemDetail({ item, index }: { item: Equipment; index: GearIndex }) {
  const router = useRouter();
  const theme = useTheme();
  const u = usage(item, index);
  const history = [...(item.services ?? [])].sort((a, b) => b.date.localeCompare(a.date));
  const receipts = attachmentsOf(item, 'receipt');
  const hasCost = !!item.price || history.some((s) => s.cost);
  const first = u.linked.at(-1);
  const last = u.linked[0];

  return (
    <>
      <HeaderAction
        label={t('common.edit')}
        onPress={() => router.push(equipmentHref({ kind: 'edit', id: item.id }))}
      />
      <View style={{ gap: 6 }}>
        <Text selectable style={{ fontWeight: '700', fontSize: 28, color: theme.text }}>
          {item.name}
        </Text>
        <Text style={{ color: theme.textSecondary, fontSize: 16 }}>{describe(item)}</Text>
        {u.due && (
          <Text style={{ color: theme.warning, fontWeight: '600', fontSize: 16 }}>
            {t('gear.serviceDue')}
          </Text>
        )}
      </View>
      <Photos item={item} />
      <Section title={t('gear.section.usage')}>
        <Metrics
          stats={[
            [String(u.linked.length), t('gear.usage.dives')],
            [formatHoursClock(u.seconds), t('gear.usage.time')],
            [String(u.since), t('gear.usage.since')],
          ]}
        />
        {first && first !== last && (
          <FormValueRow selectable label={t('gear.usage.first')} value={formatDiveDate(first.when)} />
        )}
        {last && <FormValueRow selectable label={t('gear.usage.last')} value={formatDiveDate(last.when)} />}
        {hasCost && (
          <FormValueRow selectable label={t('gear.usage.costPerDive')} value={money(u.costPerDive, item.currency)} />
        )}
      </Section>
      <Section title={t('gear.section.service')}>
        <FormValueRow selectable label={t('gear.service.next')} value={dateLabel(item.due)} />
        <FormValueRow selectable label={t('gear.service.interval')} value={item.interval} />
        {history.map((s, j) => (
          <View key={s.date + j} style={{ gap: 4 }}>
            <FormValueRow selectable
              label={dateLabel(s.date)!}
              value={money(s.cost, item.currency) ?? t('gear.service.done')}
            />
            {!!s.notes && <Text style={{ color: theme.text }}>{s.notes}</Text>}
          </View>
        ))}
        <ActionButton
          label={t('gear.service.manage')}
          onPress={() => router.push(equipmentHref({ kind: 'service', id: item.id }))}
        />
      </Section>
      {item.serial || item.purchase || item.price || item.notes || receipts.length ? (
        <Section title={t('gear.section.info')}>
          <FormValueRow selectable label={t('gear.field.serial')} value={item.serial} />
          <FormValueRow selectable label={t('gear.details.purchased')} value={dateLabel(item.purchase)} />
          <FormValueRow selectable label={t('gear.field.price')} value={money(item.price, item.currency)} />
          {!!item.notes && (
            <Text selectable style={{ color: theme.text, fontSize: 16 }}>
              {item.notes}
            </Text>
          )}
          {receipts.map((path, i) => (
            <Row
              key={path}
              label={t('gear.receipt.label', { number: i + 1 })}
              value={path.split('.').at(-1)?.toUpperCase()}
              onPress={() =>
                shareExisting(attachmentFile(path).uri, {}).catch((error) =>
                  alertFailure(t('gear.saveFailed'), error),
                )
              }
            />
          ))}
        </Section>
      ) : null}
      {u.linked.length > 0 && (
        <Section title={t('gear.section.linked')}>
          {u.linked.map((d) => (
            <Entry
              key={d.id}
              name={d.siteName || '#' + d.number}
              detail={
                formatDiveDate(d.when) +
                ' · ' +
                t('gear.minutes', { count: Math.round(d.durationSec / 60) })
              }
              onPress={() => router.push({ pathname: '/dives/[id]', params: { id: d.id } })}
            />
          ))}
        </Section>
      )}
    </>
  );
}

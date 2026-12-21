// AI-generated (Claude)
// One item: photos, what the dives say about it, service and purchase.

import { Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { shareAsync } from 'expo-sharing';

import { HeaderAction } from '@/components/header-action';
import { FormSection as Section, FormButtonRow as Row } from '@/components/form';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/i18n';
import type { Equipment } from '@/lib/portable';
import { usage } from '@/models/equipment';
import type { GearIndex } from '@/models/gear';
import { equipmentHref } from './data';
import {
  Entry,
  Fact,
  Metrics,
  Photos,
  dateLabel,
  describe,
  diveDateLabel,
  local,
  receiptPaths,
  showError,
} from './ui';
import { GearAction } from './action';

const money = (amount: string | number | null | undefined, currency?: string) =>
  amount === null || amount === undefined || amount === ''
    ? undefined
    : [typeof amount === 'number' ? amount.toFixed(2) : amount, currency].filter(Boolean).join(' ');

function hours(seconds: number) {
  return Math.floor(seconds / 3600) + ':' + String(Math.floor(seconds / 60) % 60).padStart(2, '0');
}

export function ItemDetail({ item, index }: { item: Equipment; index: GearIndex }) {
  const router = useRouter();
  const theme = useTheme();
  const u = usage(item, index);
  const history = [...(item.services ?? [])].sort((a, b) => b.date.localeCompare(a.date));
  const receipts = receiptPaths(item);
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
            [hours(u.seconds), t('gear.usage.time')],
            [String(u.since), t('gear.usage.since')],
          ]}
        />
        {first && first !== last && (
          <Fact label={t('gear.usage.first')} value={diveDateLabel(first.when)} />
        )}
        {last && <Fact label={t('gear.usage.last')} value={diveDateLabel(last.when)} />}
        {hasCost && (
          <Fact label={t('gear.usage.costPerDive')} value={money(u.costPerDive, item.currency)} />
        )}
      </Section>
      <Section title={t('gear.section.service')}>
        <Fact label={t('gear.service.next')} value={dateLabel(item.due)} />
        <Fact label={t('gear.service.interval')} value={item.interval} />
        {history.map((s, j) => (
          <View key={s.date + j} style={{ gap: 4 }}>
            <Fact
              label={dateLabel(s.date)!}
              value={money(s.cost, item.currency) ?? t('gear.service.done')}
            />
            {!!s.notes && <Text style={{ color: theme.text }}>{s.notes}</Text>}
          </View>
        ))}
        <GearAction
          label={t('gear.service.manage')}
          onPress={() => router.push(equipmentHref({ kind: 'service', id: item.id }))}
        />
      </Section>
      {item.serial || item.purchase || item.price || item.notes || receipts.length ? (
        <Section title={t('gear.section.info')}>
          <Fact label={t('gear.field.serial')} value={item.serial} />
          <Fact label={t('gear.details.purchased')} value={dateLabel(item.purchase)} />
          <Fact label={t('gear.field.price')} value={money(item.price, item.currency)} />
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
              onPress={() => shareAsync(local(path)).catch(showError)}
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
                diveDateLabel(d.when) +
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

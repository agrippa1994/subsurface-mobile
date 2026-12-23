// AI-generated (Claude)
// Adding equipment to many past dives. The diver picks items and dives, then
// reviews exactly which dives (with their computers) gain which items before
// anything is written. Nothing is inferred: a suit description or a computer
// serial is a search aid, never proof of which physical item was worn.

import { useMemo, useState } from 'react';
import { Alert, FlatList, Text, View } from 'react-native';
import { useRouter } from 'expo-router';

import {
  FormSection as Section,
  FormField as Field,
  FormButtonRow as Row,
} from '@/components/form';
import { ActionButton } from '@/components/action-button';
import { useTheme } from '@/hooks/use-theme';
import { formatDiveDate } from '@/models/date-format';
import { t } from '@/i18n';
import type { EquipmentBook } from '@/lib/logbook-file';
import { logbookStamp, sameLogbook } from '@/lib/logbook-persist';
import type { DiveSummary } from '@/models';
import { gearIds } from '@/models/gear';
import type { GearReview } from '@/lib/dive-changes';
import { useAssignGear } from '@/queries/logbook-mutations';
import { getDive } from '../../../modules/ssrf-core/src';
import { ItemChoices } from './configuration-form';
import { Entry, Page, showError } from './ui';

const title = (d: DiveSummary) => `#${d.number} · ${formatDiveDate(d.when)} ${d.siteName}`.trim();

type Review = GearReview & {
  /** The inventory the review was made against. */
  inventory: string;
  ids: string[];
  rows: { id: number; title: string; computers: string }[];
};

export function BulkAssign({ book, dives }: { book: EquipmentBook; dives: DiveSummary[] }) {
  const router = useRouter();
  const theme = useTheme();
  const assign = useAssignGear();
  const [ids, setIds] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  // Selection by dive id, tied to the logbook it was made in.
  const [selection, setSelection] = useState(() => ({
    stamp: logbookStamp(),
    ids: new Set<number>(),
  }));
  const [review, setReview] = useState<Review | null>(null);
  const selected = sameLogbook(selection.stamp) ? selection.ids : new Set<number>();

  const candidates = useMemo(
    () =>
      dives
        .filter((d) => !d.invalid && !d.planned)
        .sort((a, b) => b.when - a.when)
        .map((d) => ({
          dive: d,
          detail: [d.suit, ...d.cylinderDescriptions, ...d.weightDescriptions, d.dcModel]
            .filter(Boolean)
            .join(' · '),
        })),
    [dives],
  );
  const query = search.trim().toLowerCase();
  const visible = query
    ? candidates.filter((c) => (title(c.dive) + ' ' + c.detail).toLowerCase().includes(query))
    : candidates;

  // A review stands only while the inventory and the logbook it saw do.
  const current = review && review.inventory === book.revision && sameLogbook(review.stamp);

  const toggleDive = (id: number) =>
    setSelection(() => {
      const next = new Set(selected);
      if (!next.delete(id)) next.add(id);
      return { stamp: logbookStamp(), ids: next };
    });

  const startReview = () => {
    if (!ids.length || !selected.size) return Alert.alert(t('gear.assign.selectFirst'));
    try {
      const byId = new Map(dives.map((d) => [d.id, d]));
      const chosen = [...selected].map((id) => byId.get(id)).filter((d) => d !== undefined);
      setReview({
        stamp: logbookStamp(),
        inventory: book.revision,
        ids,
        dives: chosen.map((d) => ({ id: d.id, when: d.when, gear: gearIds(d.tags) })),
        rows: chosen.map((d) => ({
          id: d.id,
          title: title(d),
          // Device ids are only in the full dive; read them for the chosen few.
          computers: getDive(d.id)
            .dcs.map((dc) =>
              [dc.model, dc.deviceId ? t('gear.assign.device', { id: dc.deviceId }) : '']
                .filter(Boolean)
                .join(' · '),
            )
            .join(', '),
        })),
      });
    } catch (error) {
      showError(error);
    }
  };

  if (review && current) {
    const names = review.ids.map((id) => book.items.find((i) => i.id === id)?.name ?? id);
    return (
      <Page>
        <Section title={t('gear.assign.items')}>
          <Text style={{ color: theme.text, fontSize: 16 }}>{names.join(', ')}</Text>
        </Section>
        <Section title={t('gear.assign.reviewTitle')} footer={t('gear.assign.reviewFooter')}>
          {review.rows.map((row) => (
            <View key={row.id} style={{ gap: 2 }}>
              <Text style={{ color: theme.text, fontSize: 16 }}>{row.title}</Text>
              {!!row.computers && (
                <Text style={{ color: theme.textSecondary, fontSize: 14 }}>{row.computers}</Text>
              )}
            </View>
          ))}
        </Section>
        <Section>
          <ActionButton
            primary
            label={t('gear.assign.confirm', { count: review.dives.length })}
            onPress={() => {
              if (!assign.isPending)
                assign.mutate(
                  { review, ids: review.ids },
                  {
                    onSuccess: () => router.back(),
                    onError: (error) => {
                      setReview(null);
                      showError(error);
                    },
                  },
                );
            }}
          />
          <ActionButton label={t('gear.assign.change')} onPress={() => setReview(null)} />
        </Section>
      </Page>
    );
  }

  const header = (
    <View style={{ gap: 18, paddingBottom: 8 }}>
      {book.configurations.length > 0 && (
        <Section title={t('gear.configurations')}>
          {book.configurations.map((c) => (
            <Row
              key={c.id}
              label={c.name}
              value="+"
              onPress={() => setIds((prev) => [...new Set([...prev, ...c.itemIds])])}
            />
          ))}
        </Section>
      )}
      <ItemChoices
        book={book}
        selected={ids}
        toggle={(id) =>
          setIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
        }
      />
      <Section title={t('gear.assign.selectDives')}>
        <Field label={t('gear.assign.search')} value={search} onChangeText={setSearch} />
        <ActionButton
          primary
          label={t('gear.assign.review', { count: selected.size })}
          onPress={startReview}
        />
      </Section>
    </View>
  );

  return (
    <FlatList
      data={visible}
      keyExtractor={(row) => String(row.dive.id)}
      ListHeaderComponent={header}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      contentInsetAdjustmentBehavior="automatic"
      style={{ backgroundColor: theme.background }}
      contentContainerStyle={{ padding: 16, paddingBottom: 100 }}
      ItemSeparatorComponent={() => <View style={{ height: 8 }} />}
      renderItem={({ item: { dive, detail } }) => (
        <Entry
          name={title(dive)}
          detail={detail}
          selected={selected.has(dive.id)}
          onPress={() => toggleDive(dive.id)}
        />
      )}
    />
  );
}

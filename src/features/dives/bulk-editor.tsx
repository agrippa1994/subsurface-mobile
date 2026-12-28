// AI-generated (Claude)
import { useMemo, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Keyboard, Text, View } from 'react-native';
import { ActionButton } from '@/components/action-button';
import { FormSection as Section } from '@/components/form';
import { Sheet } from '@/components/sheet';
import { TextButton } from '@/components/text-button';
import { BulkForm, fieldLabels } from './bulk-form';
import { useGear } from '@/queries/equipment';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/i18n';
import { LogbookLockedError, type DiveSummary } from '@/models';
import { BulkError, type Draft } from '@/models/bulk-edit';
import { distinctLabels, reviewBulk, type BulkReview } from '@/models/bulk-review';
import { formatDiveDateTime } from '@/models/date-format';
import type { LogbookStamp } from '@/models/logbook-stamp';
import { useSites } from '@/queries/logbook';
import { useBulkEdit } from '@/queries/logbook-mutations';

type EditorProps = {
  /** The logbook the selection was made in. */
  stamp: LogbookStamp;
  close: () => void;
  done: () => void;
  all: DiveSummary[];
  selected: DiveSummary[];
};
/** Above the list, on Android and in a tablet's sidebar. */
export function BulkActions({
  selected,
  hidden,
  found,
  select,
  edit,
}: {
  selected: number;
  /** How many of them the search leaves out. */
  hidden: number;
  /** How many dives it finds. */
  found: number;
  select: () => void;
  edit: () => void;
}) {
  const theme = useTheme();
  return (
    <View style={{ backgroundColor: theme.backgroundElement, paddingHorizontal: 16 }}>
      {hidden > 0 && (
        <Text style={{ color: theme.textSecondary }}>{t('bulk.hidden', { count: hidden })}</Text>
      )}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap' }}>
        <TextButton label={t('bulk.select', { count: found })} onPress={select} />
        {selected > 0 && (
          <TextButton label={t('bulk.edit', { count: selected })} onPress={edit} />
        )}
      </View>
    </View>
  );
}
function ReviewList({ review }: { review: BulkReview }) {
  const theme = useTheme();
  const labels = fieldLabels();
  return (
    <FlatList
      data={review.items}
      keyExtractor={(r) => String(r.id)}
      contentContainerStyle={{ gap: 20, paddingBottom: 16 }}
      renderItem={({ item: { title, changes } }) => (
        <Section title={title}>
          {changes.map(({ field: key, before, after }) => (
            <View
              key={key}
              accessible
              accessibilityLabel={[
                labels[key],
                t('bulk.before'),
                before,
                t('bulk.after'),
                after,
              ].join(', ')}
              style={{ gap: 5 }}
            >
              <Text style={{ fontSize: 13, color: theme.textSecondary }}>{labels[key]}</Text>
              <Text style={{ fontSize: 16, color: theme.textSecondary }}>{before}</Text>
              <Text style={{ fontSize: 17, fontWeight: '600', color: theme.text }}>→ {after}</Text>
            </View>
          ))}
        </Section>
      )}
    />
  );
}
export function BulkEditor({ all, selected, stamp, close, done }: EditorProps) {
  const [draft, set] = useState<Draft>({});
  const [review, show] = useState<BulkReview>();
  const { data: sites } = useSites();
  const [gearRequested, requestGear] = useState(false);
  const book = useGear(gearRequested).data;
  const siteLabels = useMemo(
    () => distinctLabels((sites ?? []).map((s) => [s.uuid, s.name] as const)),
    [sites],
  );
  const gearLabels = useMemo(
    () => distinctLabels((book?.items ?? []).map((i) => [i.id, i.name] as const)),
    [book],
  );
  const mutation = useBulkEdit();

  function handleError(error: unknown) {
    if (error instanceof LogbookLockedError) return Alert.alert(error.message);
    if (!(error instanceof BulkError)) return Alert.alert(t('bulk.failed'));
    if (error.code === 'inventory') {
      set({ ...draft, gear: undefined });
      show(undefined);
    }
    if (error.code === 'stale') done();
    Alert.alert(t(`bulk.${error.code}`, { number: error.number }));
  }
  function preview() {
    try {
      const next = reviewBulk(
        all,
        selected,
        draft,
        stamp,
        siteLabels,
        gearLabels,
        formatDiveDateTime,
        book?.revision,
      );
      Keyboard.dismiss();
      show(next);
    } catch (error) {
      handleError(error);
    }
  }
  const cancel = () => {
    if (mutation.isPending) return;
    if (review) show(undefined);
    else close();
  };
  return (
    <Sheet
      title={
        review
          ? t('bulk.changed', { count: review.rows.length, total: selected.length })
          : t('diveList.selected', { count: selected.length })
      }
      left={{ label: review ? t('common.back') : t('common.cancel'), onPress: cancel }}
      right={review ? undefined : { label: t('bulk.preview'), onPress: preview }}
      onClose={cancel}
    >
      {review ? (
        <ReviewList review={review} />
      ) : (
        <BulkForm
          all={all}
          selected={selected}
          book={book}
          sites={sites ?? []}
          loadGear={() => requestGear(true)}
          siteLabels={siteLabels}
          gearLabels={gearLabels}
          draft={draft}
          set={set}
        />
      )}
      {mutation.isPending ? (
        <ActivityIndicator accessibilityLabel={t('bulk.saving')} />
      ) : review ? (
        <ActionButton
          primary
          label={t('bulk.apply')}
          onPress={() =>
            mutation.mutate(review, {
              onSuccess: done,
              onError: handleError,
            })
          }
        />
      ) : null}
    </Sheet>
  );
}

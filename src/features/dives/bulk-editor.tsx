import { useHeaderHeight } from 'expo-router/react-navigation';
import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Keyboard,
  Modal,
  Pressable,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FormSection as Section } from '@/components/form';
import { Row, fieldLabels } from './bulk-controls';
import { BulkForm } from './bulk-form';
import { GearAction as Action } from '@/features/equipment/action';
import { useGear } from '@/features/equipment/data';
import { useTheme } from '@/hooks/use-theme';
import { currentLanguage, t } from '@/i18n';
import { LogbookLockedError } from '../../../modules/ssrf-core/src';
import type { DiveSummary } from '@/models';
import { BulkError, filteredIds, type Draft } from '@/models/bulk-edit';
import {
  distinctLabels,
  reviewBulk,
  type BulkSession,
  type BulkReview,
} from '@/models/bulk-review';
import { useSites } from '@/queries/logbook';
import { useBulkEdit } from '@/queries/logbook-mutations';

type EditorProps = {
  session: BulkSession;
  close: () => void;
  done: () => void;
  all: DiveSummary[];
  selected: DiveSummary[];
};
type Props = {
  selected: DiveSummary[];
  matches: DiveSummary[];
  select: () => void;
  edit?: () => void;
};
// The large iOS navigation bar overlays non-scrolling content. The tablet
// sidebar and Android already lay out the controls below their own headers.
function InsetActions(props: Props) {
  const height = useHeaderHeight();
  return (
    <View style={{ paddingTop: height }}>
      <Actions {...props} />
    </View>
  );
}

export function BulkActions({ pane, ...props }: Props & { pane: boolean }) {
  return process.env.EXPO_OS === 'ios' && !pane ? (
    <InsetActions {...props} />
  ) : (
    <Actions {...props} />
  );
}

function Actions(props: Props) {
  const theme = useTheme();
  const ids = filteredIds(props.matches);
  const hidden = props.selected.filter((d) => !ids.has(d.id)).length;
  return (
    <View style={{ backgroundColor: theme.backgroundElement, paddingHorizontal: 12 }}>
      {hidden > 0 && (
        <Text style={{ color: theme.textSecondary }}>{t('bulk.hidden', { count: hidden })}</Text>
      )}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap' }}>
        <Row label={t('bulk.select', { count: ids.size })} onPress={props.select} />
        {props.edit && !!props.selected.length && (
          <Row label={t('bulk.edit', { count: props.selected.length })} onPress={props.edit} />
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
export function BulkEditor({ all, selected, session, close, done }: EditorProps) {
  const theme = useTheme();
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
  const mutation = useBulkEdit(() => Alert.alert(t('bulk.unsaved'), t('bulk.retry')));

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
      const date = new Intl.DateTimeFormat(currentLanguage(), {
        timeZone: 'UTC',
        dateStyle: 'medium',
        timeStyle: 'short',
      });
      const next = reviewBulk(
        all,
        selected,
        draft,
        session,
        siteLabels,
        gearLabels,
        (seconds) => date.format(seconds * 1000),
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
    <Modal visible onRequestClose={cancel} presentationStyle="pageSheet" animationType="slide">
      <SafeAreaView
        style={{ flex: 1, backgroundColor: theme.background, paddingHorizontal: 16, gap: 12 }}
      >
        <View
          style={{
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
          }}
        >
          <Row label={review ? t('bulk.back') : t('ui.cancel')} onPress={cancel} />
          <Text
            accessibilityRole="header"
            style={{
              color: theme.text,
              fontWeight: '600',
              fontSize: 16,
              flexShrink: 1,
              textAlign: 'center',
            }}
          >
            {review
              ? t('bulk.changed', { count: review.rows.length, total: selected.length })
              : t('diveList.selected', { count: selected.length })}
          </Text>
          {!review && (
            <Pressable
              accessibilityRole="button"
              style={{ minHeight: 48, justifyContent: 'center', paddingHorizontal: 6 }}
              onPress={preview}
            >
              <Text
                style={{
                  fontWeight: '600',
                  fontSize: 16,
                  color: theme.action,
                }}
              >
                {t('bulk.preview')}
              </Text>
            </Pressable>
          )}
        </View>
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
          <Action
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
      </SafeAreaView>
    </Modal>
  );
}

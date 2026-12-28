// AI-generated (Claude)
import { useState } from 'react';
import {
  ActionSheetIOS,
  ActivityIndicator,
  Alert,
  FlatList,
  Linking,
  Pressable,
  Text,
  StyleSheet,
  View,
} from 'react-native';

import { SymbolView } from '@/components/symbol';
import { TextButton } from '@/components/text-button';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/i18n';
import { type Dive } from '@/models';
import { captureStart, parseSeconds, photoURI } from '@/models/dive-photos';
import { zoneOf } from '@/models/wall-clock';
import { useUpdateDive } from '@/queries/logbook-mutations';

import { photos } from '@/lib/dive-photos';
import { logbookStamp, unchangedSince } from '@/lib/logbook-persist';
import type { LogbookStamp } from '@/models/logbook-stamp';

import { ActionRow } from './detail/rows';
import { CandidateTile, GalleryTile, time, type Candidate, type Picture } from './photo-tiles';
import type { useDivePhotos } from './use-dive-photos';

export function DivePhotos({
  dive,
  media,
}: {
  dive: Dive;
  media: ReturnType<typeof useDivePhotos>;
}) {
  const theme = useTheme();
  const update = useUpdateDive();
  const [correction, setCorrection] = useState(0);
  const [review, setReview] = useState<{
    stamp: LogbookStamp;
    replacement?: string;
    candidates: Candidate[];
  }>();
  const [busy, setBusy] = useState(false);
  const { pictures } = dive;
  const { access, resolved, reload, open } = media;

  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    try {
      await action();
    } catch {
      Alert.alert(t('dive.media.error'), t('dive.media.retry'));
    } finally {
      setBusy(false);
    }
  }

  async function save(add: Picture[], remove?: string) {
    await update.mutateAsync({ id: dive.id, patch: { media: { add, remove } } });
    setReview(undefined);
  }

  function stillCurrent(stamp: LogbookStamp) {
    if (unchangedSince(stamp)) return true;
    setReview(undefined);
    Alert.alert(t('dive.media.changed'));
    return false;
  }

  async function choose(auto: boolean, replace?: Picture) {
    if (!photos) return;
    const stamp = logbookStamp();
    const status = await photos.access(true);
    reload();
    if (status === 'denied' || status === 'unknown') return;
    const start = captureStart(dive.when, zoneOf(dive.dcs[0]), correction);
    const assets = auto
      ? await photos.matches(start, start + dive.durationSec)
      : await photos.pick(!!replace);
    if (!stillCurrent(stamp) || (!auto && !assets.length)) return;
    const candidates = assets
      .filter(
        (asset) =>
          !pictures.some(
            (p) =>
              p.filename !== replace?.filename &&
              (photoURI(asset) === p.filename || resolved[p.filename]?.local === asset.local),
          ),
      )
      .map((asset) => ({
        asset,
        filename: photoURI(asset),
        selected: true,
        offsetSec: replace?.offsetSec ?? (asset.time == null ? 0 : Math.round(asset.time - start)),
      }));
    if (!candidates.length) return Alert.alert(t('dive.media.none'));
    setReview({ stamp, replacement: replace?.filename, candidates });
  }

  function secondsPrompt(
    title: string,
    label: string,
    value: number,
    apply: (next: number) => void,
  ) {
    Alert.prompt(
      title,
      label,
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('common.save'),
          onPress: (input = '') => {
            const seconds = parseSeconds(input);
            if (seconds === null) Alert.alert(t('dive.media.invalid'));
            else apply(seconds);
          },
        },
      ],
      'plain-text',
      String(value),
      'numbers-and-punctuation',
    );
  }

  function options(item: Picture) {
    ActionSheetIOS.showActionSheetWithOptions(
      {
        title: t('dive.media.marker', { time: time(item.offsetSec) }),
        options: [
          t('dive.media.editTime'),
          t('dive.media.relink'),
          t('dive.media.unlink'),
          t('common.cancel'),
        ],
        cancelButtonIndex: 3,
        destructiveButtonIndex: 2,
      },
      (index) => {
        if (index === 0)
          secondsPrompt(
            t('dive.media.editTime'),
            t('dive.media.offset'),
            item.offsetSec,
            (offsetSec) => void run(() => save([{ ...item, offsetSec }], item.filename)),
          );
        if (index === 1) void run(() => choose(false, item));
        if (index === 2) void run(() => save([], item.filename));
      },
    );
  }

  const divider = <View style={[styles.divider, { backgroundColor: theme.separator }]} />;
  const selected = review?.candidates.filter((p) => p.selected) ?? [];
  const items: (Candidate | Picture)[] = review?.candidates ?? pictures;
  return (
    <View>
      {review && (
        <Text style={[styles.review, { color: theme.text }]}>{t('dive.media.review')}</Text>
      )}
      {items.length > 0 && (
        <FlatList
          horizontal
          showsHorizontalScrollIndicator={false}
          key={review ? 'review' : 'gallery'}
          data={items}
          contentContainerStyle={styles.strip}
          keyExtractor={(item) => item.filename}
          renderItem={({ item }) => 'selected' in item ? (
            <CandidateTile
              item={item}
              busy={busy}
              toggle={() => setReview(previous => previous && ({
                ...previous,
                candidates: previous.candidates.map(p =>
                  p === item ? { ...p, selected: !p.selected } : p),
              }))}
            />
          ) : (
            <GalleryTile item={item} asset={resolved[item.filename]} busy={busy} open={open} edit={options} />
          )}
        />
      )}
      {busy && <ActivityIndicator style={styles.loading} />}
      {review ? (
        <>
          {divider}
          <View style={styles.toolbar}>
            <TextButton
              label={t('common.cancel')}
              disabled={busy}
              onPress={() => setReview(undefined)}
            />
            <TextButton
              label={`${t('common.save')} (${selected.length})`}
              disabled={busy || !selected.length}
              onPress={() =>
                stillCurrent(review.stamp) && run(() =>
                  save(
                    selected.map(({ filename, offsetSec }) => ({ filename, offsetSec })),
                    review.replacement,
                  ),
                )
              }
            />
          </View>
        </>
      ) : (
        photos && (
          <>
            {pictures.length > 0 && divider}
            {access === 'denied' ? (
              <ActionRow
                symbol="gearshape"
                label={t('dive.media.settings')}
                disabled={busy}
                onPress={() => void Linking.openSettings()}
              />
            ) : (
              <>
                <ActionRow
                  symbol="photo.on.rectangle"
                  label={t('dive.media.pick')}
                  disabled={busy}
                  onPress={() => run(() => choose(false))}
                />
                {divider}
                <View style={styles.row}>
                  <View style={styles.fill}>
                    <ActionRow
                      symbol="clock"
                      label={t('dive.media.match')}
                      detail={
                        correction
                          ? t('dive.media.adjusted', {
                              seconds: correction > 0 ? '+' + correction : String(correction),
                            })
                          : undefined
                      }
                      disabled={busy}
                      onPress={() => run(() => choose(true))}
                    />
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('dive.media.clock')}
                    disabled={busy}
                    onPress={() =>
                      secondsPrompt(
                        t('dive.media.clock'),
                        t('dive.media.correction'),
                        correction,
                        setCorrection,
                      )
                    }
                    style={styles.control}
                  >
                    <SymbolView name="slider.horizontal.3" size={19} tintColor={theme.accent} />
                  </Pressable>
                </View>
                {access === 'limited' && (
                  <>
                    {divider}
                    <ActionRow
                      symbol="gearshape"
                      label={t('dive.media.manage')}
                      disabled={busy}
                      onPress={() =>
                        run(async () => {
                          await photos?.manage();
                          reload();
                        })
                      }
                    />
                  </>
                )}
              </>
            )}
          </>
        )
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  strip: { padding: Spacing.three, gap: Spacing.two + Spacing.one },
  row: { flexDirection: 'row', alignItems: 'center' },
  fill: { flex: 1 },
  divider: { height: StyleSheet.hairlineWidth, marginLeft: Spacing.three },
  review: { fontSize: 15, paddingHorizontal: Spacing.three, paddingTop: Spacing.three },
  toolbar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    paddingHorizontal: Spacing.three,
  },
  control: {
    minHeight: 48,
    minWidth: 48,
    paddingHorizontal: Spacing.three,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loading: { padding: Spacing.two },
});

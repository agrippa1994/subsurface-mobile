// AI-generated (Claude)
import { useEffect, useState } from 'react';
import {
  ActionSheetIOS,
  ActivityIndicator,
  Alert,
  AppState,
  FlatList,
  Image,
  Linking,
  Pressable,
  Text,
  StyleSheet,
  View,
} from 'react-native';

import { SymbolView, type SFSymbol } from '@/components/symbol';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/i18n';
import { formatDuration, type Dive } from '@/models';
import { captureStart, parsePhotoURI, photoURI, type PhotoAsset } from '@/models/dive-photos';
import { useUpdateDive } from '@/queries/logbook-mutations';

import { getHistoryState } from '../../../modules/ssrf-core/src';
import { photos, type Access } from '@/lib/dive-photos';

type Picture = NonNullable<Dive['pictures']>[number];
type Candidate = Picture & { asset: PhotoAsset; selected: boolean };

function time(seconds: number) {
  return (seconds < 0 ? '−' : '') + formatDuration(Math.abs(seconds));
}

export function Thumb({ asset }: { asset?: PhotoAsset }) {
  const theme = useTheme();
  const [data, setData] = useState<string | null>();
  useEffect(() => {
    let active = true;
    if (asset)
      photos
        ?.thumbnail(asset.local)
        .then((value) => {
          if (active) setData(value);
        })
        .catch(() => {
          if (active) setData(null);
        });
    return () => {
      active = false;
    };
  }, [asset]);
  return (
    <View style={[styles.image, { backgroundColor: theme.backgroundSelected }]}>
      {data ? (
        <Image source={{ uri: 'data:image/jpeg;base64,' + data }} style={StyleSheet.absoluteFill} />
      ) : asset && data === undefined ? (
        <ActivityIndicator />
      ) : (
        <>
          <SymbolView name="icloud.slash" size={24} tintColor={theme.textSecondary} />
          <Text style={{ color: theme.textSecondary, fontSize: 13 }}>
            {t('dive.media.unavailable')}
          </Text>
        </>
      )}
      {asset?.video && (
        <View style={styles.duration}>
          <SymbolView name="play.fill" size={10} tintColor="white" />
          <Text style={styles.durationText}>{formatDuration(asset.duration)}</Text>
        </View>
      )}
    </View>
  );
}

export function useDivePhotos(dive?: Dive) {
  const [access, setAccess] = useState<Access>('unknown');
  const [resolved, setResolved] = useState<Record<string, PhotoAsset>>({});
  const [revision, refresh] = useState(0);
  useEffect(() => {
    if (!photos) return;
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh((n) => n + 1);
    });
    return () => sub.remove();
  }, []);
  useEffect(() => {
    if (!photos) return;
    const library = photos;
    let active = true;
    async function load() {
      const status = await library.access(false);
      if (!active) return;
      setAccess(status);
      const entries = await Promise.all(
        (dive?.pictures ?? []).map(async ({ filename }) => {
          const ref = parsePhotoURI(filename);
          const asset =
            ref && (status === 'full' || status === 'limited')
              ? await library.resolve(ref.id, ref.cloud)
              : null;
          return [filename, asset] as const;
        }),
      );
      if (active)
        setResolved(Object.fromEntries(entries.filter(([, a]) => a)) as Record<string, PhotoAsset>);
    }
    load().catch(() => {
      if (active) setResolved({});
    });
    return () => {
      active = false;
    };
  }, [dive?.pictures, revision]);

  async function open(asset?: PhotoAsset) {
    if (!asset && photos && access === 'unknown') {
      await photos.access(true);
      refresh((n) => n + 1);
      return;
    }
    if (!asset || !(await photos?.open(asset.local).catch(() => false))) {
      Alert.alert(t('dive.media.unavailable'), t('dive.media.retry'));
    }
  }
  const markers = (dive?.pictures ?? [])
    .filter((p) => parsePhotoURI(p.filename))
    .map(({ filename, offsetSec }) => ({
      filename,
      offsetSec,
      duration: resolved[filename]?.video ? resolved[filename].duration : 0,
      onPress: () => open(resolved[filename]),
    }));
  return { access, resolved, markers, open, reload: () => refresh((n) => n + 1) };
}

function PhotoCaption({ stamp, local = false }: { stamp: string; local?: boolean }) {
  const theme = useTheme();
  return (
    <View style={styles.caption}>
      <SymbolView name="timer" size={13} tintColor={theme.textSecondary} />
      <Text style={[styles.stamp, { color: theme.text }]}>{stamp}</Text>
      {local && <Text style={{ color: theme.warning, fontSize: 12 }}>{t('dive.media.local')}</Text>}
    </View>
  );
}

function CandidateTile({ item, busy, toggle }: { item: Candidate; busy: boolean; toggle: () => void }) {
  const theme = useTheme();
  const stamp = time(item.offsetSec);
  return (
    <View style={styles.tile}>
      <Pressable
        accessibilityRole="checkbox"
        accessibilityLabel={t('dive.media.marker', { time: stamp })}
        accessibilityState={{ checked: item.selected }}
        disabled={busy}
        onPress={toggle}
        style={({ pressed }) => ({ opacity: pressed || !item.selected ? 0.55 : 1 })}
      >
        <Thumb asset={item.asset} />
        <View style={[styles.selection, { backgroundColor: item.selected ? theme.accent : '#0005' }]}>
          {item.selected && <SymbolView name="checkmark" size={14} tintColor="white" />}
        </View>
        <PhotoCaption stamp={stamp} local={!item.asset.cloud} />
      </Pressable>
    </View>
  );
}

function GalleryTile({ item, asset, busy, open, edit }: {
  item: Picture;
  asset?: PhotoAsset;
  busy: boolean;
  open: (asset?: PhotoAsset) => Promise<void>;
  edit: (item: Picture) => void;
}) {
  const theme = useTheme();
  const stamp = time(item.offsetSec);
  const label = t('dive.media.marker', { time: stamp });
  const link = parsePhotoURI(item.filename);
  return (
    <View style={styles.tile}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={asset ? label : t('dive.media.unavailable') + ', ' + label}
        disabled={busy || !photos || !link}
        onPress={() => void open(asset)}
        style={({ pressed }) => ({ opacity: pressed ? 0.55 : 1 })}
      >
        <Thumb key={asset?.local} asset={asset} />
        <PhotoCaption stamp={stamp} />
        {!link && (
          <Text numberOfLines={1} ellipsizeMode="middle" style={{ color: theme.textSecondary, fontSize: 12 }}>
            {item.filename}
          </Text>
        )}
      </Pressable>
      {photos && link && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('common.edit') + ', ' + label}
          disabled={busy}
          onPress={() => edit(item)}
          style={styles.more}
        >
          <View style={styles.disc}>
            <SymbolView name="ellipsis" size={16} tintColor="white" />
          </View>
        </Pressable>
      )}
    </View>
  );
}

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
    revision: number;
    replacement?: string;
    candidates: Candidate[];
  }>();
  const [busy, setBusy] = useState(false);
  const pictures = dive.pictures ?? [];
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

  function stillCurrent(revision: number) {
    if (revision === getHistoryState().revision) return true;
    setReview(undefined);
    Alert.alert(t('dive.media.changed'));
    return false;
  }

  async function choose(auto: boolean, replace?: Picture) {
    if (!photos) return;
    const revision = getHistoryState().revision;
    const status = await photos.access(true);
    reload();
    if (status === 'denied' || status === 'unknown') return;
    const start = captureStart(dive.when, dive.dcs[0]?.timezoneOffset, correction);
    const assets = auto
      ? await photos.matches(start, start + dive.durationSec)
      : await photos.pick(!!replace);
    if (!stillCurrent(revision) || (!auto && !assets.length)) return;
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
    setReview({ revision, replacement: replace?.filename, candidates });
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
          onPress: (input?: string) => {
            const raw = input?.trim() ?? '';
            if (!/^[+-]?\d+$/.test(raw) || Math.abs(Number(raw)) > 2147483647) {
              Alert.alert(t('dive.media.invalid'));
              return;
            }
            apply(Number(raw));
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

  function action(symbol: SFSymbol, title: string, onPress: () => void, detail?: string) {
    return (
      <Pressable
        accessibilityRole="button"
        disabled={busy}
        onPress={onPress}
        style={({ pressed }) => [
          styles.action,
          pressed && { backgroundColor: theme.backgroundSelected },
        ]}
      >
        <SymbolView name={symbol} size={20} tintColor={theme.accent} style={styles.icon} />
        <View style={styles.label}>
          <Text style={{ color: theme.accent, fontSize: 17 }}>{title}</Text>
          {detail && <Text style={{ color: theme.textSecondary, fontSize: 13 }}>{detail}</Text>}
        </View>
      </Pressable>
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
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={() => {
                setReview(undefined);
              }}
              style={styles.control}
            >
              <Text style={{ color: theme.accent, fontSize: 16 }}>{t('common.cancel')}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              disabled={busy || !selected.length}
              onPress={() =>
                stillCurrent(review.revision) && run(() =>
                  save(
                    selected.map(({ filename, offsetSec }) => ({ filename, offsetSec })),
                    review.replacement,
                  ),
                )
              }
              style={styles.control}
            >
              <Text
                style={{
                  color: selected.length ? theme.accent : theme.textSecondary,
                  fontSize: 16,
                  fontWeight: '600',
                }}
              >
                {t('common.save')} ({selected.length})
              </Text>
            </Pressable>
          </View>
        </>
      ) : (
        photos && (
          <>
            {pictures.length > 0 && divider}
            {access === 'denied' ? (
              action('gearshape', t('dive.media.settings'), () => void Linking.openSettings())
            ) : (
              <>
                {action('photo.on.rectangle', t('dive.media.pick'), () => run(() => choose(false)))}
                {divider}
                <View style={styles.row}>
                  {action(
                    'clock',
                    t('dive.media.match'),
                    () => run(() => choose(true)),
                    correction
                      ? t('dive.media.adjusted', {
                          seconds: correction > 0 ? '+' + correction : String(correction),
                        })
                      : undefined,
                  )}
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
                    {action('gearshape', t('dive.media.manage'), () =>
                      run(async () => {
                        await photos?.manage();
                        reload();
                      }),
                    )}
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
  tile: { width: 148 },
  image: {
    height: 110,
    borderRadius: 12,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.one,
  },
  duration: {
    position: 'absolute',
    bottom: Spacing.two,
    right: Spacing.two,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    backgroundColor: '#000a',
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 3,
  },
  durationText: { fontSize: 12, fontVariant: ['tabular-nums'], color: 'white', fontWeight: '600' },
  more: {
    position: 'absolute',
    top: 0,
    right: 0,
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disc: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#0009',
    alignItems: 'center',
    justifyContent: 'center',
  },
  selection: {
    position: 'absolute',
    right: Spacing.two,
    top: Spacing.two,
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: 'white',
    alignItems: 'center',
    justifyContent: 'center',
  },
  caption: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: Spacing.one,
    marginTop: Spacing.two,
  },
  stamp: { fontSize: 13, fontVariant: ['tabular-nums'], fontWeight: '500' },
  row: { flexDirection: 'row', alignItems: 'center' },
  action: {
    flexDirection: 'row',
    flexGrow: 1,
    flexShrink: 1,
    alignItems: 'center',
    gap: Spacing.two + Spacing.one,
    minHeight: 50,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  icon: { width: 24, height: 24 },
  label: { flex: 1, gap: Spacing.half },
  divider: { height: StyleSheet.hairlineWidth, marginLeft: Spacing.three },
  review: { fontSize: 15, paddingHorizontal: Spacing.three, paddingTop: Spacing.three },
  toolbar: { flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap' },
  control: {
    minHeight: 48,
    minWidth: 48,
    paddingHorizontal: Spacing.three,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loading: { padding: Spacing.two },
});

// AI-generated (Claude)
// One photo or video in the dive's strip: already linked, or offered for linking.
import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from 'react-native';

import { SymbolView } from '@/components/symbol';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/i18n';
import { photos } from '@/lib/dive-photos';
import { type Dive } from '@/models';
import { parsePhotoURI, type PhotoAsset } from '@/models/dive-photos';
import { formatDuration } from '@/models/duration';

export type Picture = NonNullable<Dive['pictures']>[number];
export type Candidate = Picture & { asset: PhotoAsset; selected: boolean };

export function time(seconds: number) {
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

export function CandidateTile({ item, busy, toggle }: { item: Candidate; busy: boolean; toggle: () => void }) {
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

export function GalleryTile({ item, asset, busy, open, edit }: {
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

const styles = StyleSheet.create({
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
});

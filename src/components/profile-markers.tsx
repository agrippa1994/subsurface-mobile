// AI-generated (Claude)
// The photos and videos of a dive, on a strip under its profile where they were taken.
import { Pressable, StyleSheet, View } from 'react-native';

import { SymbolView } from '@/components/symbol';
import { t } from '@/i18n';
import { formatDuration } from '@/models/duration';

/** `duration` is a video's, and 0 for a photo. */
export type ProfileMarker = {
  filename: string;
  offsetSec: number;
  duration: number;
  onPress: () => void;
};

const MIN_WIDTH = 18;

export function ProfileMarkers({
  markers,
  view,
  x,
  color,
}: {
  markers: readonly ProfileMarker[];
  view: { from: number; to: number };
  x: (sec: number) => number;
  color: string;
}) {
  return (
    <View style={styles.strip}>
      {markers.map(({ filename, offsetSec, duration, onPress }) => {
        if (offsetSec > view.to || offsetSec + duration < view.from) return null;
        const left = x(Math.max(view.from, offsetSec));
        const right = x(Math.min(view.to, offsetSec + duration));
        const width = Math.max(MIN_WIDTH, right - left);
        return (
          <Pressable
            key={filename}
            onPress={onPress}
            accessibilityRole="button"
            accessibilityLabel={t('dive.media.marker', { time: formatDuration(offsetSec) })}
            style={[styles.target, { left: (left + right - width) / 2, width }]}>
            <View style={[styles.marker, { backgroundColor: color }]}>
              {duration > 0 ? (
                <SymbolView name="play.fill" size={10} tintColor="white" />
              ) : (
                <View style={styles.photo} />
              )}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  strip: {
    height: 38,
  },
  target: {
    position: 'absolute',
    top: 0,
    height: 38,
    justifyContent: 'center',
  },
  marker: {
    height: 16,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  photo: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: 'white',
  },
});

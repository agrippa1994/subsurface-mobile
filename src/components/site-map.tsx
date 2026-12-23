// AI-generated (Claude)
// The dive-site map: shows a site's position and, when editable, picks one.
//
// Where there is no map (see components/platform-map.tsx) it degrades to the
// coordinate readout rather than an empty grey box. Coordinates cross the module boundary as microdegrees and
// are converted here (see models/site-edit.ts).

import { StyleSheet, Text, View } from 'react-native';

import { MAPS_AVAILABLE, PlatformMap } from '@/components/platform-map';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { degreesToUdeg, udegToDegrees } from '@/models';
import { formatCoordinates, SITE_ZOOM, WORLD_ZOOM } from '@/models/site-edit';
import { t } from '@/i18n';

export { MAPS_AVAILABLE };

export type SiteMapProps = {
  latUdeg: number | null;
  lonUdeg: number | null;
  /** Tapping the map moves the marker. */
  editable?: boolean;
  onPick?: (latUdeg: number, lonUdeg: number) => void;
  height?: number;
  title?: string;
  /** Edge to edge inside a card that already has the corners and the border. */
  flush?: boolean;
};

export function SiteMap({
  latUdeg,
  lonUdeg,
  editable = false,
  onPick,
  height = 220,
  title,
  flush = false,
}: SiteMapProps) {
  const theme = useTheme();
  const hasPosition = latUdeg !== null && lonUdeg !== null;
  const coordinates = hasPosition
    ? { latitude: udegToDegrees(latUdeg), longitude: udegToDegrees(lonUdeg) }
    : { latitude: 0, longitude: 0 };

  if (!MAPS_AVAILABLE) {
    return (
      <View
        style={[
          styles.fallback,
          { height, backgroundColor: theme.backgroundElement, borderColor: theme.separator },
        ]}>
        <Text style={{ color: theme.textSecondary }}>
          {hasPosition ? formatCoordinates(latUdeg, lonUdeg) : t('sites.noPosition')}
        </Text>
        <Text style={[styles.fallbackHint, { color: theme.textSecondary }]}>
          {t('charts.mapUnavailable')}
        </Text>
      </View>
    );
  }

  return (
    <View
      style={[styles.mapFrame, { height, borderColor: theme.separator }, flush ? styles.flush : null]}>
      <PlatformMap
        style={StyleSheet.absoluteFill}
        // The camera is only the *initial* position, so it must not be rebuilt
        // on every marker move - otherwise the map jumps back while panning.
        cameraPosition={{ coordinates, zoom: hasPosition ? SITE_ZOOM : WORLD_ZOOM }}
        markers={
          hasPosition
            ? [{ id: 'site', coordinates, title: title ?? t('common.diveSite'), systemImage: 'mappin' }]
            : []
        }
        onMapClick={
          editable && onPick
            ? (event) => {
                const { latitude, longitude } = event.coordinates ?? {};
                if (latitude === undefined || longitude === undefined) {
                  return;
                }
                onPick(degreesToUdeg(latitude), degreesToUdeg(longitude));
              }
            : undefined
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  mapFrame: {
    borderRadius: Spacing.three,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  flush: {
    borderRadius: 0,
    borderWidth: 0,
  },
  fallback: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.one,
    borderRadius: Spacing.three,
    borderWidth: StyleSheet.hairlineWidth,
  },
  fallbackHint: {
    fontSize: 13,
  },
});

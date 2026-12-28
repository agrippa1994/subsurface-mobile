// AI-generated (Claude)
// The iOS map: Apple Maps through expo-maps. The Android side is platform-map.tsx,
// which also declares the props both share.

import { AppleMaps } from 'expo-maps';
import type { Ref } from 'react';

import type { PlatformMapProps } from './platform-map';

export function PlatformMap({
  ref,
  style,
  cameraPosition,
  markers,
  showsUserLocation = false,
  onMapClick,
  onCameraMove,
  onMarkerClick,
}: PlatformMapProps) {
  return (
    <AppleMaps.View
      ref={ref as Ref<AppleMaps.MapView>}
      style={style}
      cameraPosition={cameraPosition}
      markers={markers}
      properties={{ mapType: AppleMaps.MapType.STANDARD, isMyLocationEnabled: showsUserLocation }}
      uiSettings={{ myLocationButtonEnabled: false }}
      onMapClick={onMapClick}
      onCameraMove={
        onCameraMove
          ? (event) =>
              onCameraMove({
                ...event,
                // expo-maps reports the zoom of the width, but shows a zoom as a square of so
                // many degrees that fits into the view. In a view wider than high that is the
                // height: with the width's zoom a map came back zoomed out.
                zoom: Math.log2(360 / Math.min(event.latitudeDelta, event.longitudeDelta)),
              })
          : undefined
      }
      onMarkerClick={onMarkerClick}
    />
  );
}

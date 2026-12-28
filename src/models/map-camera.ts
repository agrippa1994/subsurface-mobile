// AI-generated (Claude)
// Where a map opens, and what it has to show.

import type { Position } from './coordinates';
import type { DiveSite } from './index';
import { udegToDegrees } from './units';

/** Where a map opens: a centre in degrees and an Apple Maps zoom level. */
export type MapCamera = { latitude: number; longitude: number; zoom: number };

/** Zoom of a map around a single site: close enough to see the reef. */
export const SITE_ZOOM = 13;
/**
 * The widest zoom of any map. On a phone it shows the world as wide as Apple Maps goes. Not
 * 1: expo-maps asks for as many degrees of latitude as of longitude, and in a view wider than
 * high Apple Maps answers more than about 120 of them with the other side of the globe.
 */
export const WORLD_ZOOM = 1.6;
/** The same for the strip of map a tablet's keyboard leaves, several times wider than high. */
export const STRIP_ZOOM = 2.75;

/** Sites the map can place: the ones with a position. */
export function mappableSites(sites: readonly DiveSite[]): DiveSite[] {
  return sites.filter((site) => site.hasGps);
}

/** How close "go to my location" zooms: about 50 km across, enough to see nearby sites. */
export const NEARBY_ZOOM = 9;

/**
 * The camera to restore a map to from what the map last reported. Null for a
 * report without a usable position.
 */
export function mapCameraFromMove(move: {
  coordinates: { latitude?: number; longitude?: number };
  zoom: number;
}): MapCamera | null {
  const { latitude, longitude } = move.coordinates;
  if (latitude === undefined || longitude === undefined || !Number.isFinite(move.zoom)) return null;
  return { latitude, longitude, zoom: Math.max(WORLD_ZOOM, move.zoom) };
}

/** The camera that frames every site of the logbook, the world if none has a position. */
export function fitSitesCamera(sites: readonly DiveSite[]): MapCamera {
  const placed = mappableSites(sites).map((site) => ({
    lat: udegToDegrees(site.latUdeg),
    lon: udegToDegrees(site.lonUdeg),
  }));
  return fitCamera(placed) ?? { latitude: 0, longitude: 0, zoom: WORLD_ZOOM };
}

/**
 * The camera that frames every place, null for none. Longitudes are framed
 * across the antimeridian when that is the shorter way round, so a trip to
 * Fiji does not open on a map of the whole Pacific's other side.
 */
export function fitCamera(places: readonly Position[]): MapCamera | null {
  if (places.length === 0) {
    return null;
  }

  // Not Math.min(...): SSI's catalogue is tens of thousands of places.
  const lats = places.map(({ lat }) => lat).sort((a, b) => a - b);
  const minLat = lats[0];
  const maxLat = lats[lats.length - 1];

  // The narrowest longitude band holding every place is the circle minus its
  // widest empty gap between neighbouring ones.
  const lons = places.map(({ lon }) => lon).sort((a, b) => a - b);
  let gap = lons[0] + 360 - lons[lons.length - 1];
  let west = lons[0];
  for (let i = 1; i < lons.length; i++) {
    if (lons[i] - lons[i - 1] > gap) {
      gap = lons[i] - lons[i - 1];
      west = lons[i];
    }
  }
  const lonSpan = 360 - gap;
  let longitude = west + lonSpan / 2;
  if (longitude > 180) {
    longitude -= 360;
  }

  const span = Math.max(maxLat - minLat, lonSpan);
  // At zoom z the map is about 360 / 2^z degrees wide; the factor leaves a
  // margin so the outermost pins are not on the edge.
  const zoom = span === 0 ? SITE_ZOOM : Math.log2(360 / (span * 1.6));
  return {
    latitude: (minLat + maxLat) / 2,
    longitude,
    zoom: Math.min(SITE_ZOOM, Math.max(WORLD_ZOOM, zoom)),
  };
}

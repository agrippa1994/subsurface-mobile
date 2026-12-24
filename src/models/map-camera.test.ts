// AI-generated (Claude)
import { describe, expect, it } from 'vitest';

import { site } from '../../tests/harness/dive-site';
import { fitSitesCamera, mapCameraFromMove, mappableSites, SITE_ZOOM } from './map-camera';

describe('map camera', () => {
  const at = (uuid: number, lat: number, lon: number) =>
    site({ uuid, latUdeg: lat * 1_000_000, lonUdeg: lon * 1_000_000 });

  it('leaves sites without a position off the map', () => {
    expect(mappableSites([site({ hasGps: false }), site({ uuid: 2 })]).map((s) => s.uuid)).toEqual([2]);
  });

  it('opens on the whole world when nothing has a position', () => {
    expect(fitSitesCamera([site({ hasGps: false })])).toEqual({ latitude: 0, longitude: 0, zoom: 1 });
  });

  it('zooms in on a single site', () => {
    expect(fitSitesCamera([at(1, 10, 20)])).toEqual({ latitude: 10, longitude: 20, zoom: SITE_ZOOM });
  });

  it('centres on the box around every site', () => {
    const camera = fitSitesCamera([at(1, 10, 20), at(2, 20, 40)]);
    expect(camera.latitude).toBeCloseTo(15);
    expect(camera.longitude).toBeCloseTo(30);
    expect(camera.zoom).toBeGreaterThan(1);
    expect(camera.zoom).toBeLessThan(SITE_ZOOM);
  });

  it('frames across the antimeridian when that is shorter', () => {
    const camera = fitSitesCamera([at(1, -17, 178), at(2, -17, -178)]);
    expect(Math.abs(camera.longitude)).toBeCloseTo(180);
    expect(camera.zoom).toBeGreaterThan(5);
  });
});

describe('mapCameraFromMove', () => {
  it('keeps the reported viewport', () => {
    expect(
      mapCameraFromMove({ coordinates: { latitude: 47, longitude: 13 }, zoom: 7.5 }),
    ).toEqual({ latitude: 47, longitude: 13, zoom: 7.5 });
  });

  it('never restores a zoom wider than the world view', () => {
    expect(mapCameraFromMove({ coordinates: { latitude: 0, longitude: 0 }, zoom: 0 })?.zoom).toBe(
      1,
    );
  });

  it('rejects a report without a position', () => {
    expect(mapCameraFromMove({ coordinates: {}, zoom: 3 })).toBeNull();
  });
});

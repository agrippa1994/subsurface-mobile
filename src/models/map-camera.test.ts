// AI-generated (Claude)
import { describe, expect, it } from 'vitest';

import { site } from '../../tests/harness/dive-site';
import {
  fitCamera,
  fitSitesCamera,
  mapCameraFromMove,
  mappableSites,
  SITE_ZOOM,
  WORLD_ZOOM,
} from './map-camera';

describe('map camera', () => {
  const at = (uuid: number, lat: number, lon: number) =>
    site({ uuid, latUdeg: lat * 1_000_000, lonUdeg: lon * 1_000_000 });

  it('leaves sites without a position off the map', () => {
    expect(mappableSites([site({ hasGps: false }), site({ uuid: 2 })]).map((s) => s.uuid)).toEqual([2]);
  });

  it('opens on the whole world when nothing has a position', () => {
    expect(fitSitesCamera([site({ hasGps: false })])).toEqual({
      latitude: 0,
      longitude: 0,
      zoom: WORLD_ZOOM,
    });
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
    // The same for places that are no sites of the logbook, such as SSI's.
    const places = [
      { lat: -17, lon: 178 },
      { lat: -17, lon: -178 },
    ];
    expect(fitCamera(places)).toEqual(camera);
    expect(fitCamera([])).toBeNull();
  });

  it('goes no wider than the world for places all around it', () => {
    const places = [
      { lat: 7, lon: 134 },
      { lat: 12, lon: -68 },
    ];
    expect(fitCamera(places)).toEqual({ latitude: 9.5, longitude: -147, zoom: WORLD_ZOOM });
  });

  it('frames a catalogue of tens of thousands', () => {
    const places = Array.from({ length: 200_000 }, (_, i) => ({ lat: i % 60, lon: i % 90 }));
    expect(fitCamera(places)).toMatchObject({ latitude: 29.5, longitude: 44.5 });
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
      WORLD_ZOOM,
    );
  });


  it('rejects a report without a position', () => {
    expect(mapCameraFromMove({ coordinates: {}, zoom: 3 })).toBeNull();
  });
});

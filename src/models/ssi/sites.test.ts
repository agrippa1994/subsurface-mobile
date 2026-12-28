// AI-generated (Claude)
// Unit tests for the SSI dive-site catalogue model. Pure TypeScript: no
// download, no file system - the catalogue is passed in as an array.
import { describe, expect, it } from 'vitest';
import type { Site } from 'divessi-client';

import {
  describeSsiSite,
  nearestSsiSite,
  reduceSsiSites,
  type SsiSite,
} from './sites';

function ssiSite(overrides: Partial<SsiSite> = {}): SsiSite {
  return { id: 1, name: 'Blue Hole', lat: 28.5721, lon: 34.5369, country: 'Egypt', ...overrides };
}

describe('reduceSsiSites', () => {
  it('keeps only the fields the picker needs', () => {
    const raw: Site[] = [
      {
        odin_dive_sites_id: 20,
        odin_dive_sites_name: 'Uberlingen - Seezeichen 24',
        odin_dive_sites_lat: 47.7705,
        odin_dive_sites_lon: 9.1377,
        odin_dive_sites_meta_country: 'Germany',
      },
    ];

    expect(reduceSsiSites(raw)).toEqual([
      { id: 20, name: 'Uberlingen - Seezeichen 24', lat: 47.7705, lon: 9.1377, country: 'Germany' },
    ]);
  });

  it('drops entries with no id or no usable name', () => {
    const raw: Site[] = [
      { odin_dive_sites_name: 'No id' },
      { odin_dive_sites_id: 2 },
      { odin_dive_sites_id: 3, odin_dive_sites_name: null },
      { odin_dive_sites_id: 4, odin_dive_sites_name: '' },
      { odin_dive_sites_id: 5, odin_dive_sites_name: 'Keeper' },
    ];

    expect(reduceSsiSites(raw).map((site) => site.id)).toEqual([5]);
  });

  it('keeps a site with no position, defaulting it to 0/0', () => {
    const reduced = reduceSsiSites([{ odin_dive_sites_id: 7, odin_dive_sites_name: 'Quarry' }]);
    expect(reduced).toEqual([{ id: 7, name: 'Quarry', lat: 0, lon: 0, country: '' }]);
  });
});

describe('reduceSsiSites wire quirks', () => {
  // The wire sends these despite the declared types, so the fixtures cast.
  const wire = (rows: unknown[]) => rows as Site[];

  it('reads a name that SSI stored as HTML', () => {
    const reduced = reduceSsiSites(
      wire([{ odin_dive_sites_id: 22175, odin_dive_sites_name: 'Samantha&#039;s Reef &amp; Wall' }]),
    );
    expect(reduced.map((site) => site.name)).toEqual(["Samantha's Reef & Wall"]);
  });

  it('keeps a site whose name is a number, as a string', () => {
    const reduced = reduceSsiSites(wire([{ odin_dive_sites_id: 129088, odin_dive_sites_name: 42 }]));
    expect(reduced.map((site) => site.name)).toEqual(['42']);
  });

  it('still drops a name that is neither a string nor a finite number', () => {
    const raw = wire([
      { odin_dive_sites_id: 1, odin_dive_sites_name: { nested: true } },
      { odin_dive_sites_id: 2, odin_dive_sites_name: Number.NaN },
    ]);
    expect(reduceSsiSites(raw)).toEqual([]);
  });

  it('drops deleted rows and keeps the other two wire forms of the marker', () => {
    const raw = wire([
      { odin_dive_sites_id: 1, odin_dive_sites_name: 'Gone', odin_dive_sites_deleted: 1 },
      { odin_dive_sites_id: 2, odin_dive_sites_name: 'Live', odin_dive_sites_deleted: 0 },
      { odin_dive_sites_id: 3, odin_dive_sites_name: 'Also live', odin_dive_sites_deleted: '' },
    ]);
    expect(reduceSsiSites(raw).map((site) => site.id)).toEqual([2, 3]);
  });
});

describe('nearestSsiSite', () => {
  const blueHole = ssiSite({ id: 2, name: 'Blue Hole', lat: 28.5721, lon: 34.5369 });
  const bells = ssiSite({ id: 3, name: 'The Bells', lat: 28.5768, lon: 34.5333 });

  it('returns the closest site with its distance', () => {
    const nearest = nearestSsiSite([bells, blueHole], { lat: 28.5722, lon: 34.537 });
    expect(nearest?.site.id).toBe(2);
    expect(nearest?.distanceMeters).toBeLessThan(50);
  });

  it('returns null when nothing is within range', () => {
    // Lake Constance is a continent away from the Red Sea.
    expect(nearestSsiSite([blueHole, bells], { lat: 47.7705, lon: 9.1377 })).toBeNull();
  });

  it('ignores sites with no position', () => {
    const positionless = ssiSite({ id: 9, name: 'Quarry', lat: 0, lon: 0 });
    expect(nearestSsiSite([positionless], { lat: 0.001, lon: 0.001 })).toBeNull();
  });

  it('returns null for an empty catalogue', () => {
    expect(nearestSsiSite([], { lat: 28.5721, lon: 34.5369 })).toBeNull();
  });
});

describe('describeSsiSite', () => {
  it('prefers the country', () => {
    expect(describeSsiSite(ssiSite())).toBe('Egypt');
  });

  it('falls back to the position, which the real data often needs', () => {
    expect(describeSsiSite(ssiSite({ country: '' }))).toBe('28.5721, 34.5369');
  });

  it('says so when there is neither', () => {
    expect(describeSsiSite(ssiSite({ country: '', lat: 0, lon: 0 }))).toBe('No position');
  });
});

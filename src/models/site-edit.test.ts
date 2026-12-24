// AI-generated (Claude)
// Unit tests for the dive-site editor model. Pure TypeScript: no native module.
import { describe, expect, it } from 'vitest';

import {
  buildSiteInput,
  findDuplicateSites,
  findNearbySites,
  isEmptySiteInput,
  siteDraftFrom,
  validateSiteDraft,
  type SiteDraft,
} from './site-edit';
import { site } from '../../tests/harness/dive-site';

function draft(overrides: Partial<SiteDraft> = {}): SiteDraft {
  return {
    uuid: 1,
    name: 'Blue Hole',
    description: 'Wall',
    notes: '',
    latUdeg: 47_376_900,
    lonUdeg: 8_541_700,
    ...overrides,
  };
}

describe('validation', () => {
  it('requires a name', () => {
    expect(validateSiteDraft(draft({ name: '  ' }))).toEqual({
      ok: false,
      message: 'A dive site needs a name.',
    });
    expect(validateSiteDraft(draft())).toEqual({ ok: true });
  });

  it('requires both halves of a position', () => {
    const result = validateSiteDraft(draft({ lonUdeg: null }));
    expect(result.ok).toBe(false);
  });

  it('accepts a site with no position at all', () => {
    expect(validateSiteDraft(draft({ latUdeg: null, lonUdeg: null }))).toEqual({ ok: true });
  });
});

describe('upsert input', () => {
  it('sends everything for a new site', () => {
    const input = buildSiteInput(
      draft({ uuid: 0, name: 'New Reef', description: '', notes: 'nice' })
    );
    expect(input).toEqual({
      name: 'New Reef',
      description: '',
      notes: 'nice',
      latUdeg: 47_376_900,
      lonUdeg: 8_541_700,
    });
    expect(input.uuid).toBeUndefined();
  });

  it('sends only what changed for an existing site', () => {
    const original = site();
    const input = buildSiteInput(siteDraftFrom(original), original);
    expect(input).toEqual({ uuid: 1 });
    expect(isEmptySiteInput(input)).toBe(true);

    const renamed = buildSiteInput({ ...siteDraftFrom(original), name: 'Blue Hole North' }, original);
    expect(renamed).toEqual({ uuid: 1, name: 'Blue Hole North' });
    expect(isEmptySiteInput(renamed)).toBe(false);
  });

  it('expresses a cleared position as 0/0', () => {
    const original = site();
    const input = buildSiteInput(
      { ...siteDraftFrom(original), latUdeg: null, lonUdeg: null },
      original
    );
    expect(input).toEqual({ uuid: 1, latUdeg: 0, lonUdeg: 0 });
  });

  it('adds a position to a site that had none', () => {
    const original = site({ hasGps: false, latUdeg: 0, lonUdeg: 0 });
    const input = buildSiteInput({ ...siteDraftFrom(original), latUdeg: 1000, lonUdeg: 2000 }, original);
    expect(input).toEqual({ uuid: 1, latUdeg: 1000, lonUdeg: 2000 });
  });
});

describe('duplicates', () => {
  const sites = [
    site({ uuid: 1, name: 'Blue Hole' }),
    site({ uuid: 2, name: 'blue hole', latUdeg: 47_376_910, lonUdeg: 8_541_710 }),
    site({ uuid: 3, name: 'Far Away', latUdeg: 10_000_000, lonUdeg: 10_000_000 }),
  ];

  it('finds same-named sites, excluding the one being edited', () => {
    expect(findDuplicateSites(draft({ uuid: 1 }), sites).map((s) => s.uuid)).toEqual([2]);
  });

  it('finds sites within the radius, nearest first', () => {
    expect(findNearbySites(draft({ uuid: 0 }), sites).map((s) => s.uuid)).toEqual([1, 2]);
    expect(findNearbySites(draft({ uuid: 1 }), sites).map((s) => s.uuid)).toEqual([2]);
  });

  it('finds nothing without a position', () => {
    expect(findNearbySites(draft({ latUdeg: null, lonUdeg: null }), sites)).toEqual([]);
  });
});

// AI-generated (Claude)
// bindings/dive-filter.cpp and text-fold.cpp. Of subsurface/tests/testdivefilter.cpp there is
// testDiveSiteFilterInvalidDives, with the filter of the app in place of the desktop's. Left
// out of it is DiveFilter's bookkeeping of hidden_by_filter and shownDives(), and its
// incremental update(): here a filter only answers for one dive.

import { afterEach, describe, expect, it, vi } from 'vitest';

import { DiveFilter } from '../../modules/ssrf-core/src/core/api/dive-filter';
import { containsIgnoringCase, foldText } from '../../modules/ssrf-core/src/core/api/text-fold';
import { Dive, DiveSite, DiveTrip } from '../../modules/ssrf-core/src/core/model';

const dive = (fields: Partial<Dive> = {}): Dive => Object.assign(new Dive(), fields);
const site = (uuid: number, name: string) => Object.assign(new DiveSite(), { uuid, name });
const at = (text: string) => Date.parse(`${text}Z`) / 1000;
const matches = (filter: object, fields: Partial<Dive>) =>
  new DiveFilter({ filter }).matches(dive(fields));

describe('testDiveSiteFilterInvalidDives', () => {
  const alpha = site(1, 'Site Alpha');
  const beta = site(2, 'Site Beta');
  const dives = [
    dive({ number: 1, when: 1000, diveSite: alpha }),
    dive({ number: 2, when: 2000, diveSite: alpha, invalid: true }),
    dive({ number: 3, when: 3000, diveSite: beta }),
  ];
  const shown = (filter: object) => {
    const made = new DiveFilter({ filter });
    return dives.filter((d) => made.matches(d)).map((d) => d.number);
  };

  it('shows all dives unfiltered, with invalid ones included', () => {
    expect(shown({ includeInvalid: true })).toEqual([1, 2, 3]);
  });

  it('shows an invalid dive at the site only if those are included', () => {
    expect(shown({ siteUuid: 1, includeInvalid: true })).toEqual([1, 2]);
    expect(shown({ siteUuid: 1, includeInvalid: false })).toEqual([1]);
    expect(shown({ siteUuid: 1 })).toEqual([1]);
  });
});

describe('the filter', () => {
  it('is every valid dive without one', () => {
    for (const args of [{}, { filter: null }, { filter: [] }]) {
      expect(new DiveFilter(args).matches(dive())).toBe(true);
      expect(new DiveFilter(args).matches(dive({ invalid: true }))).toBe(false);
    }
  });

  it('includes both ends of a period and of a depth', () => {
    const period = { fromWhen: 1000, toWhen: 2000 };
    expect([999, 1000, 2000, 2001].map((when) => matches(period, { when }))).toEqual([
      false,
      true,
      true,
      false,
    ]);
    const depths = { minDepthMm: 10000, maxDepthMm: 20000 };
    expect([9999, 10000, 20000, 20001].map((maxdepth) => matches(depths, { maxdepth }))).toEqual([
      false,
      true,
      true,
      false,
    ]);
  });

  it('knows a trip by its id', () => {
    const trip = new DiveTrip();
    expect(matches({ tripId: trip.id }, { divetrip: trip })).toBe(true);
    expect(matches({ tripId: trip.id + 1 }, { divetrip: trip })).toBe(false);
    expect(matches({ tripId: trip.id }, {})).toBe(false);
  });

  it('finds part of a tag, and of a buddy or a guide', () => {
    expect(matches({ tag: 'CAV' }, { tags: ['deep', 'cave'] })).toBe(true);
    expect(matches({ tag: 'wreck' }, { tags: ['deep', 'cave'] })).toBe(false);
    expect(matches({ buddy: 'anna' }, { buddy: 'Hanna, Joe' })).toBe(true);
    expect(matches({ buddy: 'anna' }, { diveguide: 'Anna' })).toBe(true);
    expect(matches({ buddy: 'anna' }, { buddy: 'Joe' })).toBe(false);
  });

  it('takes planned dives out if asked', () => {
    const planned = dive();
    planned.dcs[0].model = 'planned dive';
    expect(new DiveFilter({ filter: { excludePlanned: true } }).matches(planned)).toBe(false);
    expect(new DiveFilter({}).matches(planned)).toBe(true);
  });

  it('refuses what is not a number', () => {
    expect(() => new DiveFilter({ filter: { tripId: 'x' } })).toThrow(/tripId/);
  });
});

describe('the recent months', () => {
  afterEach(() => vi.useRealTimers());
  const start = (recentMonths: number, nowWhen: number) =>
    new DiveFilter({ filter: { recentMonths, nowWhen } }).periodStart();

  it('goes back to the same day and time, or the last day of a shorter month', () => {
    expect(start(1, at('2024-03-31T10:20:30'))).toBe(at('2024-02-29T10:20:30'));
    expect(start(1, at('2023-03-31T10:20:30'))).toBe(at('2023-02-28T10:20:30'));
    expect(start(3, at('2024-02-15T00:00:00'))).toBe(at('2023-11-15T00:00:00'));
    expect(start(12, at('2024-02-29T23:59:59'))).toBe(at('2023-02-28T23:59:59'));
  });

  it('starts after that moment', () => {
    const filter = { recentMonths: 1, nowWhen: at('2024-03-10T12:00:00') };
    const when = at('2024-02-10T12:00:00');
    expect(matches(filter, { when })).toBe(false);
    expect(matches(filter, { when: when + 1 })).toBe(true);
  });

  it('goes by the clock without a moment', () => {
    vi.useFakeTimers({ now: at('2024-03-10T12:00:00') * 1000 });
    const offset = new Date().getTimezoneOffset() * 60;
    expect(start(1, 0)).toBe(at('2024-02-10T12:00:00') - offset);
  });

  it('is no period without months', () => {
    expect(new DiveFilter({}).periodStart()).toBe(0);
  });
});

describe('text without case', () => {
  it('folds Latin, Greek and Cyrillic', () => {
    expect(foldText('AZ ÀÞ× Ÿ ĀŽŁ')).toBe('az àþ× ÿ āžł');
    expect(foldText('ΆΈΌΎΏ ΑΩ ς')).toBe('άέόύώ αω σ');
    expect(foldText('ЁЯ Ґ')).toBe('ёя ґ');
  });

  it('leaves alone what it has no small letter for', () => {
    expect(foldText('ß ı İ 日本 \u{1F31F}')).toBe('ß ı İ 日本 \u{1F31F}');
  });

  it('finds everything with nothing', () => {
    expect(containsIgnoringCase('', '')).toBe(true);
    expect(containsIgnoringCase('ΒΑΘΟΣ', 'βαθος')).toBe(true);
    expect(containsIgnoringCase('abc', 'd')).toBe(false);
  });
});

// AI-generated (Claude)
// Tests for the dive-list presentation model.
//
// The pure cases below use hand-built summaries; the last block drives the real
// bindings over the host harness against the logbook the app bundles as its
// sample, so the grouping is checked against data a user actually sees.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { join } from 'node:path';

import type { DiveSummary } from './index';
import { DiveMode } from './index';
import {
  buildDiveSearchIndex,
  groupDivesByTrip,
  noTripLabel,
  untitledTripLabel,
  ratingStars,
  readMissingMediaCounts,
  searchDives,
  searchResultsText,
  sectionSubtitle,
  sortDivesNewestFirst,
  toDiveRow,
  toSiteDiveRow,
} from './dive-list';
import { SsrfHost } from '../../tests/harness/ssrf-host';
import { REPO_ROOT } from '../../tests/harness/fixtures';
import { IMPERIAL_UNITS, METRIC_UNITS } from './units';


function summary(overrides: Partial<DiveSummary> & { id: number }): DiveSummary {
  return {
    number: 0,
    when: 0,
    durationSec: 0,
    maxDepthMm: 0,
    meanDepthMm: 0,
    waterTempMkelvin: 0,
    rating: 0,
    visibility: 0,
    siteUuid: 0,
    siteName: '',
    tripId: 0,
    tripLocation: '',
    buddy: '',
    diveguide: '',
    suit: '',
    tags: [],
    cylinderDescriptions: [],
    weightDescriptions: [],
    divemode: DiveMode.OC,
    dcModel: '',
    planned: false,
    invalid: false,
    ...overrides,
  };
}

const DAY = 86400;

describe('sortDivesNewestFirst', () => {
  it('orders by timestamp, newest first', () => {
    const dives = [
      summary({ id: 1, when: 100 }),
      summary({ id: 2, when: 300 }),
      summary({ id: 3, when: 200 }),
    ];
    expect(sortDivesNewestFirst(dives).map((d) => d.id)).toEqual([2, 3, 1]);
  });

  it('breaks ties by dive number so the order is stable', () => {
    const dives = [
      summary({ id: 1, when: 100, number: 7 }),
      summary({ id: 2, when: 100, number: 9 }),
    ];
    expect(sortDivesNewestFirst(dives).map((d) => d.id)).toEqual([2, 1]);
  });

  it('does not mutate its input', () => {
    const dives = [summary({ id: 1, when: 100 }), summary({ id: 2, when: 300 })];
    sortDivesNewestFirst(dives);
    expect(dives.map((d) => d.id)).toEqual([1, 2]);
  });
});

describe('groupDivesByTrip', () => {
  it('groups the dives of a trip', () => {
    const sections = groupDivesByTrip([
      summary({ id: 1, when: 1 * DAY, tripId: 7, tripLocation: 'Red Sea' }),
      summary({ id: 2, when: 2 * DAY, tripId: 7, tripLocation: 'Red Sea' }),
      summary({ id: 3, when: 3 * DAY, tripId: 7, tripLocation: 'Red Sea' }),
    ]);
    expect(sections).toHaveLength(1);
    expect(sections[0].title).toBe('Red Sea');
    expect(sections[0].tripId).toBe(7);
    expect(sections[0].dives.map((d) => d.id)).toEqual([3, 2, 1]);
    expect(sections[0].newestWhen).toBe(3 * DAY);
    expect(sections[0].oldestWhen).toBe(1 * DAY);
  });

  it('keeps two visits to the same place apart', () => {
    const sections = groupDivesByTrip([
      summary({ id: 1, when: 1 * DAY, tripId: 7, tripLocation: 'Elba' }),
      summary({ id: 2, when: 50 * DAY, tripId: 8, tripLocation: 'Bonaire' }),
      summary({ id: 3, when: 100 * DAY, tripId: 9, tripLocation: 'Elba' }),
    ]);
    expect(sections.map((s) => s.title)).toEqual(['Elba', 'Bonaire', 'Elba']);
    expect(sections.map((s) => s.dives.length)).toEqual([1, 1, 1]);
  });

  it('keeps two neighbouring trips with one location apart', () => {
    const sections = groupDivesByTrip([
      summary({ id: 1, when: 1 * DAY, tripId: 7, tripLocation: 'Elba' }),
      summary({ id: 2, when: 2 * DAY, tripId: 8, tripLocation: 'Elba' }),
    ]);
    expect(sections.map((s) => s.tripId)).toEqual([8, 7]);
  });

  it('collects trip-less dives under one label and merges adjacent ones', () => {
    const sections = groupDivesByTrip([
      summary({ id: 1, when: 1 * DAY }),
      summary({ id: 2, when: 2 * DAY }),
      summary({ id: 3, when: 3 * DAY, tripId: 7, tripLocation: 'Elba' }),
    ]);
    expect(sections.map((s) => s.title)).toEqual(['Elba', noTripLabel()]);
    expect(sections[1].dives.map((d) => d.id)).toEqual([2, 1]);
  });

  it('shows a trip without a location as a trip, not as no trip', () => {
    const sections = groupDivesByTrip([summary({ id: 1, tripId: 7, tripLocation: '   ' })]);
    expect(sections[0].title).toBe(untitledTripLabel());
    expect(sections[0].tripId).toBe(7);
  });

  it('keeps every dive of a trip in its one section when dives lie between them', () => {
    const sections = groupDivesByTrip([
      summary({ id: 1, when: 1 * DAY, tripId: 7, tripLocation: 'Elba' }),
      summary({ id: 2, when: 2 * DAY }),
      summary({ id: 3, when: 3 * DAY, tripId: 8, tripLocation: 'Bonaire' }),
      summary({ id: 4, when: 4 * DAY, tripId: 7, tripLocation: 'Elba' }),
    ]);
    expect(sections.map((s) => s.title)).toEqual(['Elba', 'Bonaire', noTripLabel()]);
    expect(sections[0].dives.map((d) => d.id)).toEqual([4, 1]);
    expect(sections[0].oldestWhen).toBe(1 * DAY);
  });

  it('returns nothing for an empty log', () => {
    expect(groupDivesByTrip([])).toEqual([]);
  });
});

describe('searchDives', () => {
  // 2011-12-13 09:00 and 2024-03-12 15:25, both wall-clock-as-UTC.
  const dives = [
    summary({ id: 1, number: 7, when: 1323766800, siteName: 'Blue Hole', buddy: 'Anna, Ben' }),
    summary({ id: 2, number: 42, when: 1710257100, siteName: 'House Reef', tripLocation: 'Dahab' }),
    summary({ id: 3, when: 1710257100, siteName: 'Canyon', diveguide: 'Anna' }),
  ];
  const index = buildDiveSearchIndex(dives);
  const ids = (query: string) => searchDives(index, query).map((d) => d.id);

  it('returns every dive for a blank query', () => {
    expect(ids('')).toEqual([1, 2, 3]);
    expect(ids('   ')).toEqual([1, 2, 3]);
  });

  it('matches site, trip, buddy and dive guide case-insensitively', () => {
    expect(ids('blue')).toEqual([1]);
    expect(ids('dahab')).toEqual([2]);
    expect(ids('BEN')).toEqual([1]);
    expect(ids('anna')).toEqual([1, 3]);
  });

  it('matches the date in several spellings', () => {
    expect(ids('13 Dec 2011')).toEqual([1]);
    expect(ids('2024-03')).toEqual([2, 3]);
    expect(ids('march')).toEqual([2, 3]);
    expect(ids('12/03/2024')).toEqual([2, 3]);
  });

  it('matches the dive number', () => {
    expect(ids('#42')).toEqual([2]);
  });

  it('requires every word to match', () => {
    expect(ids('anna 2024')).toEqual([3]);
    expect(ids('anna dahab')).toEqual([]);
  });
});

describe('searchResultsText', () => {
  it('counts the matches against the whole log', () => {
    expect(searchResultsText(3, 120)).toBe('3 of 120 dives');
    expect(searchResultsText(1, 1)).toBe('1 dive found');
    expect(searchResultsText(5, 5)).toBe('5 dives found');
  });
});

it('shows linked media on clients with pictures but no summary count', async () => {
  const dives = [summary({ id: 1 }), summary({ id: 2, mediaCount: 0 }), summary({ id: 3 })];
  const reads: number[] = [];
  const rows = await readMissingMediaCounts(dives, (id) => {
    reads.push(id);
    if (id === 3) throw new Error('dive removed');
    return { pictures: [{ filename: 'photo.jpg', offsetSec: 2 }, { filename: 'video.mov', offsetSec: 5 }] };
  }, () => false);
  expect(reads).toEqual([1, 3]);
  expect(toDiveRow(rows[0], METRIC_UNITS).mediaCount).toBe(2);
  expect(rows[1]).toBe(dives[1]);
  expect(rows[2]).toBe(dives[2]);
  expect(dives[0].mediaCount).toBeUndefined();
  expect(await readMissingMediaCounts(dives, () => ({}), () => true)).toBe(dives);
});

describe('toDiveRow', () => {
  // 2011-12-13T06:35:00Z, the first dive of subsurface/dives/test29.xml.
  const dive = summary({
    id: 4,
    number: 12,
    when: 1323758100,
    durationSec: 2535,
    maxDepthMm: 20100,
    rating: 4,
    siteName: 'Tauchsee',
    tripLocation: 'Austria',
  });

  it('announces attached media only on dives with links', () => {
    expect(toDiveRow(dive, METRIC_UNITS).mediaCount).toBe(0);
    for (const count of [1, 3]) {
      const row = toDiveRow({ ...dive, mediaCount: count }, METRIC_UNITS);
      expect(row.mediaCount).toBe(count);
      expect(row.accessibilityLabel).toContain(count === 1 ? '1 attachment' : '3 attachments');
    }
  });

  it('renders depth and duration in metric', () => {
    const row = toDiveRow(dive, METRIC_UNITS);
    expect(row.depthText).toBe('20.1 m');
    expect(row.durationText).toBe('42:15');
  });

  it('renders depth in feet when the setting is imperial', () => {
    expect(toDiveRow(dive, IMPERIAL_UNITS).depthText).toBe('66 ft');
  });

  it('renders date, time and dive number', () => {
    const row = toDiveRow(dive, METRIC_UNITS);
    // TZ is pinned to UTC for the test run (see vitest.config.ts).
    expect(row.dateText).toBe('13 Dec 2011');
    expect(row.timeText).toBe('06:35');
    expect(row.numberText).toBe('#12');
    expect(row.badgeText).toBe('12');
    expect(row.title).toBe('Tauchsee');
  });

  it('renders the logged wall-clock time whatever zone the phone is in', () => {
    // `when` is the dive's local time stored as if it were UTC: test29.xml
    // says time='06:35:00', so a phone in Vienna (UTC+1 in December) must not
    // turn it into 07:35.
    const zone = process.env.TZ;
    process.env.TZ = 'Europe/Vienna';
    try {
      const row = toDiveRow(dive, METRIC_UNITS);
      expect(row.dateText).toBe('13 Dec 2011');
      expect(row.timeText).toBe('06:35');
    } finally {
      process.env.TZ = zone;
    }
  });

  it('falls back from site name to trip location to a placeholder', () => {
    expect(toDiveRow(summary({ id: 1, tripLocation: 'Austria' }), METRIC_UNITS).title).toBe('Austria');
    expect(toDiveRow(summary({ id: 1 }), METRIC_UNITS).title).toBe('Unnamed dive');
  });

  it('omits missing depth and duration instead of printing zeroes', () => {
    const empty = toDiveRow(summary({ id: 1, maxDepthMm: 0, durationSec: 0 }), METRIC_UNITS);
    expect(empty.depthText).toBe('');
    expect(empty.durationText).toBe('');
    const depthOnly = toDiveRow(summary({ id: 1, maxDepthMm: 12000, durationSec: 0 }), METRIC_UNITS);
    expect(depthOnly.depthText).toBe('12 m');
    expect(depthOnly.durationText).toBe('');
  });

  it('leaves the dive number blank when there is none', () => {
    expect(toDiveRow(summary({ id: 1, number: 0 }), METRIC_UNITS).numberText).toBe('');
  });

  it('still fills the list badge for an unnumbered dive', () => {
    expect(toDiveRow(summary({ id: 1, number: 0 }), METRIC_UNITS).badgeText).toBe('-');
  });

  it('puts date and time under the title', () => {
    expect(toDiveRow(dive, METRIC_UNITS).subtitle).toBe('13 Dec 2011, 06:35');
  });

  it('leads with the date inside a site, where the site name would repeat', () => {
    const row = toSiteDiveRow(dive, METRIC_UNITS);
    expect(row.title).toBe('13 Dec 2011, 06:35');
    expect(row.subtitle).toBe('Austria');
    expect(toSiteDiveRow({ ...dive, tripLocation: '' }, METRIC_UNITS).subtitle).toBe('');
  });

  it('spells the row out for VoiceOver instead of leaving it shorthand', () => {
    expect(toDiveRow(dive, METRIC_UNITS).accessibilityLabel).toBe(
      'Tauchsee, 13 Dec 2011 at 06:35, dive number 12, maximum depth 20.1 m, ' +
        'duration 42 minutes, rated 4 of 5'
    );
  });

  it('speaks a long dive in hours and minutes, not as a clock time', () => {
    const long = summary({ id: 1, when: 1323758100, durationSec: 3600 + 5 * 60 });
    expect(toDiveRow(long, METRIC_UNITS).accessibilityLabel).toContain(
      'duration 1 hour 5 minutes'
    );
  });

  it('says a dive is invalid, which the row only marks with a word in the corner', () => {
    const label = toDiveRow(summary({ id: 1, invalid: true }), METRIC_UNITS).accessibilityLabel;
    expect(label).toContain('marked invalid');
  });

  it('marks a planned dive, and says so', () => {
    const row = toDiveRow(summary({ id: 1, planned: true }), METRIC_UNITS);
    expect(row.planned).toBe(true);
    expect(row.accessibilityLabel).toContain('planned, not logged');
    expect(toDiveRow(summary({ id: 1 }), METRIC_UNITS).planned).toBe(false);
  });

  it('leaves out what the dive does not have', () => {
    const label = toDiveRow(summary({ id: 1, when: 1323758100 }), METRIC_UNITS)
      .accessibilityLabel;
    expect(label).toBe('Unnamed dive, 13 Dec 2011 at 06:35');
  });
});

describe('sectionSubtitle', () => {
  it('shows a single date for a one-day section', () => {
    const [section] = groupDivesByTrip([
      summary({ id: 1, when: 1323758100, tripLocation: 'Austria' }),
    ]);
    expect(sectionSubtitle(section)).toBe('1 dive - 13 Dec 2011');
  });

  it('shows a range for a multi-day section', () => {
    const sections = groupDivesByTrip([
      summary({ id: 1, when: 1323758100, tripLocation: 'Austria' }),
      summary({ id: 2, when: 1323758100 + 2 * DAY, tripLocation: 'Austria' }),
    ]);
    expect(sectionSubtitle(sections[0])).toBe('2 dives - 13 Dec 2011 to 15 Dec 2011');
  });
});

describe('ratingStars', () => {
  it('clamps to 0..5', () => {
    expect(ratingStars(0)).toBe('');
    expect(ratingStars(3)).toBe('***');
    expect(ratingStars(9)).toBe('*****');
    expect(ratingStars(-1)).toBe('');
  });
});

describe('the bundled sample logbook', () => {
  // The app copies this file into its documents directory on first run, so what
  // the list shows on a fresh install is exactly what this block checks.
  const SAMPLE = join(REPO_ROOT, 'assets/sample/sample-log.ssrf');
  let host: SsrfHost;
  let dives: DiveSummary[];

  beforeAll(async () => {
    host = new SsrfHost();
    await host.loadFromXML(SAMPLE);
    dives = await host.listDives();
  });

  afterAll(async () => {
    await host?.close();
  });

  it('loads the 18 dives the sample contains', () => {
    expect(dives).toHaveLength(18);
  });

  it('groups them into trip sections, newest first', () => {
    const sections = groupDivesByTrip(dives);
    expect(sections.length).toBeGreaterThan(1);
    expect(sections.reduce((n, s) => n + s.dives.length, 0)).toBe(dives.length);

    // Sections and the dives inside them are ordered newest-first, and the
    // sections do not overlap in time.
    for (const section of sections) {
      expect(section.newestWhen).toBeGreaterThanOrEqual(section.oldestWhen);
      const whens = section.dives.map((d) => d.when);
      expect(whens).toEqual([...whens].sort((a, b) => b - a));
    }
    for (let i = 1; i < sections.length; i++) {
      expect(sections[i - 1].oldestWhen).toBeGreaterThanOrEqual(sections[i].newestWhen);
    }
  });

  it('renders every dive as a row with a title and a date', () => {
    for (const dive of dives) {
      const row = toDiveRow(dive, METRIC_UNITS);
      expect(row.title).not.toBe('');
      expect(row.dateText).toMatch(/\d{4}$/);
      expect(row.timeText).toMatch(/^\d{2}:\d{2}$/);
    }
  });
});

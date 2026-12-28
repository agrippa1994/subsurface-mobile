// AI-generated (Claude)
// In German the app shows a decimal comma. What leaves it, or is read by a program, has to
// keep the point: records for SSI and Apple Health, the MCP server's answers, links to a maps
// app, positions, and the logbook with what a diver typed in German.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { Dive, DiveSite, PlotInfo, StatsSummary } from '../src/models';
import { formatCoordinateInput, formatCoordinates } from '../src/models/coordinates';
import { newCylinderDraft } from '../src/models/cylinder-edit';
import { newDiveFormValues, newDiveInput } from '../src/models/dive-form';
import {
  diveIdentity,
  healthDiveInfo,
  healthSamples,
  withSamples,
} from '../src/models/health-sync';
import { mapsLink } from '../src/models/maps-link';
import { BREAKDOWNS, diveOut, siteOut } from '../src/models/mcp/format';
import { convertDiveToSsi } from '../src/models/ssi/converter';
import { convertSsiLogbookToSsrf } from '../src/models/ssi/ssrf-import';
import { formatDepth, METRIC_UNITS } from '../src/models/units';
import { newWeightDraft } from '../src/models/weight-edit';
import { fixture, tempDir } from './harness/fixtures';
import { inGerman } from './harness/german';
import { SsrfHost } from './harness/ssrf-host';

const POINT = /\d\.\d/;
const COMMA = /\d,\d/;

let host: SsrfHost;
let dives: { dive: Dive; profile: PlotInfo; site?: DiveSite }[];
let sites: DiveSite[];
let summary: StatsSummary;

beforeAll(async () => {
  host = new SsrfHost();
  await host.configure();
  await host.loadFromXML(fixture('abitofeverything.ssrf'));
  sites = await host.listDiveSites();
  summary = await host.getStatistics();
  dives = [];
  for (const { id } of await host.listDives()) {
    const dive = await host.getDive(id);
    const site = sites.find(({ uuid }) => uuid === dive.siteUuid);
    dives.push({ dive, profile: await host.getProfile(id), site });
  }
});

afterAll(() => host.close());

/** The same from the German app as from the English one, with figures that show it. */
function expectSame(read: () => unknown): void {
  const english = read();
  expect(JSON.stringify(english)).toMatch(POINT);
  expect(inGerman(read)).toEqual(english);
}

describe('what leaves the German app', () => {
  it('has a comma on its screens, or this file would prove nothing', () => {
    expect(inGerman(() => formatDepth(18300, METRIC_UNITS))).toBe('18,3 m');
  });

  const ssiRecords = () =>
    dives.map(({ dive, profile, site }) =>
      convertDiveToSsi({ dive, profile, site, ssiSiteId: 1, ssiBuddyIds: [], nr: 1, diveRef: 'ref' }),
    );

  it('is the same record for SSI', () => {
    expectSame(ssiRecords);
  });

  it('is the same logbook out of what SSI has', () => {
    expectSame(() => convertSsiLogbookToSsrf({ divelog: { logbook_details: ssiRecords() } }).xml);
  });

  it('is the same workout for Apple Health', () => {
    // A text that changed would also have every dive written to Health again.
    expectSame(() =>
      dives.map(({ dive, profile, site }) =>
        withSamples(
          healthDiveInfo(dive, diveIdentity(dive), site, ['Suunto']),
          healthSamples(profile.entry, dive.durationSec),
        ),
      ),
    );
  });

  it('is the same answer of the MCP server', () => {
    expectSame(() => dives.map(({ dive, site }) => diveOut(dive, site)));
    expectSame(() => sites.map(siteOut));
    expectSame(() => Object.values(BREAKDOWNS).map((breakdown) => breakdown(summary)));
  });

  it('is the same link to a maps app', () => {
    const site = { name: 'Blue Hole', hasGps: true, latUdeg: 28572080, lonUdeg: 34537270 };
    expectSame(() => [mapsLink(site, 'ios'), mapsLink(site, 'android')]);
  });

  it('is a position with a point, since a comma parts its two halves', () => {
    expect(inGerman(() => formatCoordinates(7340746, 134450729))).toBe('7.3407N 134.4507O');
    expectSame(() => formatCoordinateInput(7340746, 134450729));
  });
});

describe('what is typed in German', () => {
  /** A new dive, with its figures typed with this separator. */
  const typed = (separator: ',' | '.') => {
    const figure = (text: string) => text.replace(',', separator);
    return newDiveInput(
      {
        ...newDiveFormValues(1772359200, METRIC_UNITS, null),
        durationText: '42',
        maxDepthText: figure('18,3'),
        meanDepthText: figure('11,2'),
        waterTempText: figure('17,5'),
        cylinders: [
          { ...newCylinderDraft(), sizeText: figure('11,1'), o2Text: figure('32,5'), startText: '200', endText: '60' },
        ],
        weights: [{ ...newWeightDraft(), weightText: figure('6,5') }],
      },
      METRIC_UNITS,
    );
  };

  it('is the same dive with a comma as with a point, in either language', () => {
    const dive = typed('.');
    expect(dive).toMatchObject({ maxDepthMm: 18300, meanDepthMm: 11200, waterTempMkelvin: 290650 });
    expect(typed(',')).toEqual(dive);
    expect(inGerman(() => typed(','))).toEqual(dive);
    expect(inGerman(() => typed('.'))).toEqual(dive);
  });

  it('reaches the logbook and a CSV file with a point', async () => {
    await host.clear();
    const { id } = await host.addDive(inGerman(() => typed(',')));

    const file = join(tempDir(), 'typed.ssrf');
    await host.saveToXML(file);
    const xml = readFileSync(file, 'utf8');
    for (const figure of ["max='18.3 m'", "'17.5 C'", "'11.1 l'", "o2='32.5%'", "'6.5 kg'"]) {
      expect(xml).toContain(figure);
    }
    expect(xml).not.toMatch(COMMA);

    const table = join(tempDir(), 'typed.csv');
    await host.exportDiveCSV(id, table, { format: 'summary' });
    expect(readFileSync(table, 'utf8')).toContain(',18.3,11.2,');
  });
});

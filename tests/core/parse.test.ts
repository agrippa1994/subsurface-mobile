// AI-generated (Claude)
// Port of subsurface/tests/testparse.cpp: files of several programs in, and the logbook that
// comes out of them compared with the one upstream has on file.
//
// Left out, for the formats the app does not read: testParseCsv, testParseTsv, testParseHUDC,
// testParseNewFormat, parseDL7, exportCSVDiveDetails, exportSubsurfaceCSV, exportCSVDiveProfile
// (the last three read a CSV back), testImportOSTCTools, testParseShearwaterCloud (and its
// GpsError, GuessTankGas and NoTankGasGuess), the DivingLog database of testParse, importDlf*
// and everything of FIT. For the stylesheets the app does not have: exportUDDF,
// exportUDDFEvents, exportUDDFTankSensors, exportDiveLogsDE, exportDiveLogsDETankSensors,
// exportDiveSitesXML, exportKML. With the importers, in tests of their own: testParseDM4,
// testParseDM5, importSuuntoJson*.

import { readFileSync } from 'node:fs';

import { unzipSync } from 'fflate';
import { beforeEach, describe, expect, it } from 'vitest';

import { addImportedDives, ImportFlags } from '../../modules/ssrf-core/src/core/divelog';
import { takeErrors } from '../../modules/ssrf-core/src/core/errors';
import { type DiveComputer, DiveLog, state } from '../../modules/ssrf-core/src/core/model';
import { applyImportStylesheet, parseXmlBuffer } from '../../modules/ssrf-core/src/core/parse-xml';
import { saveDivesBuffer } from '../../modules/ssrf-core/src/core/save-xml';
import { runSteps } from '../../modules/ssrf-core/src/core/steps';
import { decodeXml } from '../../modules/ssrf-core/src/core/xml/decode';
import {
  attributeOf,
  nextInTree,
  readDocument,
  rootElement,
  type XmlChild,
} from '../../modules/ssrf-core/src/core/xml/dom';
import { transformToText } from '../../modules/ssrf-core/src/core/xml/xslt';
import { fixture } from '../harness/fixtures';

const read = (name: string): string => decodeXml(readFileSync(fixture(name)));

function parse(text: string, log: DiveLog, name = 'test'): void {
  expect(runSteps(parseXmlBuffer(text, name, log))).toBe(0);
}

const parseFile = (name: string, log: DiveLog): void => parse(read(name), log, name);

const save = (log: DiveLog, selectOnly = false, anonymize = false): string =>
  saveDivesBuffer(log, selectOnly, anonymize).join('');

/** FILE_COMPARE: line by line, without the white space around a line. */
const lines = (text: string): string[] =>
  text
    .trimEnd()
    .split('\n')
    .map((line) => line.trim());

function expectFile(text: string, name: string): void {
  expect(lines(text)).toEqual(lines(read(name)));
}

let log: DiveLog;

beforeEach(() => {
  log = new DiveLog();
  state.log = log;
  state.fingerprints = [];
  takeErrors();
});

describe('our own logbooks', () => {
  it('reads version 2 and version 3', () => {
    parseFile('test40.xml', log);
    parseFile('test42.xml', log);
    // Upstream's file has a dive of a DivingLog database as well.
    const expected = read('test40-42.xml')
      .replace(/<site uuid='deadbeef'[\s\S]*?<\/site>\n/, '')
      .replace(/<dive number='417'[\s\S]*?<\/dive>\n/, '');
    expect(lines(save(log))).toEqual(lines(expected));
  });

  it('exports the selected dives with their trip', () => {
    parseFile('test-selected-trip-export.xml', log);
    expect(log.dives).toHaveLength(5);
    expect(log.trips).toHaveLength(2);
    for (const index of [0, 2, 4]) log.dives[index].selected = true;

    const xml = save(log, true);
    expect(xml.match(/<trip/g)).toHaveLength(1);
    expect(xml).toContain("location='Selected Trip'");
    expect(xml).toContain('<notes>Trip notes</notes>');
    expect(xml).not.toContain('Unselected Trip');
    const order = ['<trip', "number='101'", "number='103'", '</trip>', "number='105'"].map((part) =>
      xml.indexOf(part),
    );
    expect(order).not.toContain(-1);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(xml).not.toContain("number='102'");
    expect(xml).not.toContain("number='104'");

    const anonymized = save(log, true, true);
    expect(anonymized).toContain("location='Xxxxxxxx Xxxx'");
    expect(anonymized).toContain('<notes>Xxxx xxxxx</notes>');
    expect(anonymized).not.toContain('Selected Trip');
    expect(anonymized).not.toContain('Trip notes');
  });

  it('reads the mapping of tank sensors', () => {
    parseFile('test-tank-sensor-mapping.xml', log);
    expectFile(save(log), 'test-tank-sensors.xml');
  });

  it('keeps mixed cylinders apart', () => {
    parseFile('ostc.xml', log);
    parseFile('vyper.xml', log);
    expectFile(save(log), 'mergedVyperOstc.xml');
  });

  it('merges dives with tank sensors', () => {
    parseFile('test-tank-sensor-mapping.xml', log);
    const other = new DiveLog();
    parseFile('test-tank-sensor-mapping-merge.xml', other);
    addImportedDives(log, other, ImportFlags.MERGE_ALL_TRIPS);
    expectFile(save(log), 'merged-tank-sensors.xml');
  });
});

describe('CSV', () => {
  it.each([
    ['xml2summarycsv.xslt', 'test-export-sensors-summary.csv'],
    ['xml2detailscsv.xslt', 'test-export-sensors-detail.csv'],
  ])('has the tank sensors with %s', (stylesheet, expected) => {
    parseFile('test-export-sensors.xml', log);
    const csv = transformToText(stylesheet, readDocument(save(log))!, { units: '0' });
    expectFile(csv, expected);
  });

  it('does not take the sensor mapping of a dive for samples without a computer', () => {
    const input = readDocument(read('test-csv-detail-bare-samples.xml'))!;
    const csv = transformToText('xml2detailscsv.xslt', input, { units: "'0'" });
    expect(csv).toBe(read('test-csv-detail-bare-samples.csv'));
  });
});

describe('divelogs.de', () => {
  it('reads the files of an archive', () => {
    const entries = unzipSync(readFileSync(fixture('TestDiveDivelogsDE.DLD')));
    for (const [name, bytes] of Object.entries(entries)) {
      if (!name.includes('pictures/') && bytes.length) parse(decodeXml(bytes), log, name);
    }
    expectFile(save(log), 'TestDiveDivelogsDE.xml');
  });
});

const extraData = (dc: DiveComputer, key: string): string =>
  dc.extraData.find((entry) => entry.key === key)?.value ?? '';

describe('UDDF', () => {
  it.each([
    ['importUDDF', 'test42.uddf', 'test-42-uddf-import-reference.xml'],
    [
      'importUDDFEvents',
      'test-uddf-export-events.uddf',
      'test-uddf-export-events-import-reference.xml',
    ],
    ['importApdInspirationUddf', 'test-apd-inspiration.uddf', 'test-apd-inspiration-reference.xml'],
    ['importUddfCcrNamespace32', 'test-uddf-ccr-3.2.uddf', 'test-uddf-ccr-reference.xml'],
    ['importUddfCcrNamespace31', 'test-uddf-ccr-3.1.uddf', 'test-uddf-ccr-reference.xml'],
    [
      'importUddfZeroBeforePositive',
      'test-uddf-zero-before-positive.uddf',
      'test-uddf-zero-before-positive-reference.xml',
    ],
  ])('%s', (_, name, expected) => {
    parseFile(name, log);
    expectFile(save(log), expected);
  });

  it('takes the duration that is not zero', () => {
    // The dive gets its duration from the samples, so only the stylesheet's own says it.
    const document = readDocument(read('test-uddf-zero-before-positive.uddf'))!;
    const transformed = runSteps(applyImportStylesheet(document))!;
    const root = rootElement(transformed)!;
    let node: XmlChild | null = root;
    while (node && !(node.type === 'element' && node.name === 'dive')) {
      node = nextInTree(node, root);
    }
    expect(node?.type === 'element' && attributeOf(node, 'duration')).toBe('5:00 min');
  });

  it('does not take a namespace that only looks like one of UDDF', () => {
    parseFile('test-uddf-non-version-namespace.uddf', log);
    expect(log.dives).toHaveLength(0);
  });

  it('reads the gradient factors a dive is linked to', () => {
    const check = (dives: DiveLog['dives']): void => {
      expect(dives).toHaveLength(18);
      const factors = dives.map(({ dcs: [dc] }) => [
        extraData(dc, 'GF Low'),
        extraData(dc, 'GF High'),
      ]);
      expect(factors).toEqual([
        ['30', '80'],
        ['41', '86'],
        ['0', '100'],
        ...Array.from({ length: 15 }, () => ['', '']),
      ]);
      expect(extraData(dives[17].dcs[0], 'Deco model')).toBe('GF 50/70');
    };
    parseFile('test-uddf-gf-linked.uddf', log);
    check(log.dives);
    const again = new DiveLog();
    parse(save(log), again);
    check(again.dives);
  });

  it.each([
    { name: 'single D-TWIN', expected: true },
    { name: 'other generator', generator: 'Other', expected: false },
    { name: 'multiple models', extraModel: '<rgbm id="other"/>', expected: false },
    { name: 'unrelated link', link: '<link ref="other"/>', expected: false },
    { name: 'multiple dives', extraDive: true, expected: false },
    { name: 'non Buehlmann', rgbm: true, expected: false },
  ])('guesses the gradient factors: $name', (options) => {
    const { generator = 'D-TWIN', extraModel = '', link = '', extraDive, rgbm } = options;
    let xml = read('test-uddf-gf-fallback.uddf').replaceAll('D-TWIN', generator);
    xml = rgbm
      ? xml
          .replaceAll('<buehlmann id="gf">', '<rgbm id="gf">')
          .replaceAll('</buehlmann>', '</rgbm>')
      : xml.replaceAll('</decomodel>', `${extraModel}</decomodel>`);
    xml = xml.replaceAll('</informationbeforedive>', `${link}</informationbeforedive>`);
    if (extraDive) {
      xml = xml.replaceAll(
        '</profiledata>',
        '<repetitiongroup><dive><informationbeforedive>' +
          '<datetime>2024-05-02T09:00:00</datetime></informationbeforedive></dive>' +
          '</repetitiongroup></profiledata>',
      );
    }
    parse(xml, log);
    expect(log.dives).toHaveLength(extraDive ? 2 : 1);
    const [dc] = log.dives[0].dcs;
    expect(extraData(dc, 'GF Low')).toBe(options.expected ? '35' : '');
    expect(extraData(dc, 'GF High')).toBe(options.expected ? '75' : '');
  });
});

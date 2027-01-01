// AI-generated (Claude)
// The app's stylesheets over every file of subsurface/dives they are for, against what
// xsltproc makes of the same. fixtures/xslt/expected.json has the hash of its result, and the
// .expected.xml files there the whole of it for the formats subsurface/dives has no file of:
// those inputs are made up, with values that are missing, odd or not numbers.
//
// XSLT_REFERENCE=1 writes the expectations anew. It needs xsltproc, which macOS has.

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';

import {
  readDocument,
  rootElement,
  serializeXml,
  stripNamespaces,
  walkDocument,
  type XmlDocument,
} from '../../modules/ssrf-core/src/core/xml/dom';
import { decodeXml, isBlank } from '../../modules/ssrf-core/src/core/xml/reader';
import { STYLESHEETS } from '../../modules/ssrf-core/src/core/xml/stylesheets.generated';
import { transform } from '../../modules/ssrf-core/src/core/xml/xslt';
import { DIVES_DIR, fixture, MODULE_ROOT, tempDir } from '../harness/fixtures';

const FIXTURES = join(__dirname, 'fixtures/xslt');
const EXPECTED = join(FIXTURES, 'expected.json');
const isReference = process.env.XSLT_REFERENCE === '1';

type Case = { name: string; text: string; sheet: string; params: Record<string, string> };

/** Every event of a tree on a line of its own, without what the core does not look at. */
function eventsOf(document: XmlDocument): string {
  const lines: string[] = [];
  walkDocument(document, {
    open(name, attributes) {
      const shown: string[] = [];
      for (let i = 0; i < attributes.length; i += 2) {
        if (attributes[i].startsWith('xmlns')) continue;
        shown.push(` ${attributes[i]}=${JSON.stringify(attributes[i + 1])}`);
      }
      lines.push(`<${name}${shown.join('')}>`);
    },
    text(value) {
      if (!isBlank(value)) lines.push(JSON.stringify(value));
    },
    close(name) {
      lines.push(`</${name}>`);
    },
  });
  return lines.join('\n');
}

const sheetOfRoot: Record<string, string> = {
  SUUNTO: 'SuuntoSDM.xslt',
  Dive: 'SuuntoDM4.xslt',
  dive: 'shearwater.xslt',
  JDiveLog: 'jdivelog2subsurface.xslt',
  dives: 'MacDive.xslt',
  DIVELOGSDATA: 'divelogs.xslt',
  uddf: 'uddf.xslt',
  profile: 'udcf.xslt',
  PROFILE: 'udcf.xslt',
  Divinglog: 'DivingLog.xslt',
  logbook: 'DiveLog.xslt',
  exportTrak: 'Mares.xslt',
};

const exportCases: [string, Record<string, string>][] = [
  ['xml2detailscsv.xslt', { units: '0' }],
  ['xml2detailscsv.xslt', { units: '1' }],
  ['xml2summarycsv.xslt', { units: '0' }],
  ['xml2summarycsv.xslt', { units: '1' }],
  ['xml2summarycsv.xslt', { units: '0', unitsDepth: '1', unitsWeight: '1' }],
];

/** The cases for a file by its root element. */
function casesOf(name: string, text: string): Case[] {
  const document = readDocument(text);
  const root = document === null ? null : rootElement(document);
  if (root === null) return [];
  if (root.name === 'divelog') {
    return exportCases.map(([sheet, params]) => ({ name, text, sheet, params }));
  }
  const sheet = sheetOfRoot[root.name];
  return sheet === undefined ? [] : [{ name, text, sheet, params: {} }];
}

/** The fields the desktop app would ask the user for, here any that exist. */
const csvFields: Record<string, string> = {
  timeField: '0',
  depthField: '1',
  tempField: '2',
  ndlField: '3',
  stopdepthField: '4',
  pressureField: '5',
};
const noCsvFields = [
  ...['dateField', 'starttimeField', 'po2Field', 'o2sensor1Field', 'o2sensor2Field'],
  ...['o2sensor3Field', 'cnsField', 'otuField', 'ttsField', 'setpointField', 'numberField'],
];
const manualFields = [
  ...['numberField', 'dateField', 'timeField', 'durationField', 'maxDepthField', 'meanDepthField'],
  ...['tagsField', 'locationField', 'gpsField', 'divemasterField', 'buddyField', 'suitField'],
  ...['notesField', 'weightField', 'airtempField', 'watertempField', 'cylindersizeField'],
  ...['startpressureField', 'endpressureField', 'visibilityField', 'ratingField', 'o2Field'],
];

/** The CSV files as the desktop app wraps them, each with two separators. */
function csvCases(): Case[] {
  const common = { date: "'20140102'", time: "'1111'", units: '0' };
  const details = {
    ...Object.fromEntries(noCsvFields.map((field) => [field, '-1'])),
    ...csvFields,
    ...common,
    delta: "'2'",
    hw: "'Some computer'",
  };
  const manual = {
    ...Object.fromEntries(manualFields.map((field, i) => [field, String(i)])),
    ...common,
    dateformat: '0',
    modeField: '-1',
    heField: '-1',
  };
  const kinds: [string, string, Record<string, string>][] = [
    ['csv', 'csv2xml.xslt', details],
    ['SubsurfaceCSV', 'subsurfacecsv.xslt', { units: '0' }],
    ['manualcsv', 'manualcsv2xml.xslt', manual],
    ['SensusCSV', 'sensuscsv.xslt', {}],
  ];
  const cases: Case[] = [];
  for (const name of readdirSync(DIVES_DIR).filter((file) => /\.(csv|tsv)$/i.test(file))) {
    const lines = readFileSync(fixture(name), 'latin1').replace(/\r/g, '').split('\n');
    const start = lines.slice(0, 20).join('\n').replace(/&/g, '&amp;').replace(/</g, '&lt;');
    for (const [root, sheet, params] of kinds) {
      for (const separatorIndex of ['0', '1']) {
        const text = `<${root}>${start}</${root}>`;
        cases.push({ name, text, sheet, params: { ...params, separatorIndex } });
      }
    }
  }
  return cases;
}

function input({ text, sheet }: Case): XmlDocument {
  const document = readDocument(text)!;
  // As the import does before it uses this stylesheet.
  if (sheet === 'uddf.xslt') {
    stripNamespaces(document, (uri) => /^http:\/\/www\.streit\.cc\/uddf\/[\d.]+\/$/.test(uri));
  }
  return document;
}

function referenceOf(item: Case): string {
  const dir = tempDir();
  for (const [name, text] of Object.entries(STYLESHEETS)) writeFileSync(join(dir, name), text);
  const path = join(dir, 'input.xml');
  writeFileSync(path, serializeXml(input(item)));
  const params = Object.entries(item.params).flatMap(([name, value]) => ['--param', name, value]);
  return execFileSync('xsltproc', ['--huge', ...params, join(dir, item.sheet), path], {
    maxBuffer: 1e9,
    encoding: 'utf8',
  });
}

const hash = (text: string) => createHash('sha1').update(text).digest('hex').slice(0, 16);

const files = readdirSync(DIVES_DIR).filter((name) =>
  /\.(xml|uddf|udcf|ssrf|divelogs|jlb)$/.test(name),
);
const cases = files.flatMap((name) => casesOf(name, decodeXml(readFileSync(fixture(name)))));
for (const archive of ['TestDiveDM3.SDE', 'TestDiveDivelogsDE.DLD']) {
  for (const [name, bytes] of Object.entries(unzipSync(readFileSync(fixture(archive))))) {
    cases.push(...casesOf(`${archive}/${name}`, decodeXml(bytes)));
  }
}
cases.push(...csvCases());

const keyOf = ({ name, sheet, params }: Case) => `${name} ${sheet} ${hash(JSON.stringify(params))}`;

describe('the stylesheets of the app', () => {
  const made: Record<string, string> = {};
  const expected: Record<string, string> = isReference
    ? made
    : JSON.parse(readFileSync(EXPECTED, 'utf8'));

  for (const item of cases) {
    it(`${item.name} with ${item.sheet} ${JSON.stringify(item.params)}`, () => {
      const result = transform(item.sheet, input(item), item.params);
      const isText = typeof result === 'string';
      const actual = isText ? result : eventsOf(result);
      if (isReference) {
        const reference = referenceOf(item);
        const shown = isText ? reference : eventsOf(readDocument(reference)!);
        expect(actual).toBe(shown);
        made[keyOf(item)] = hash(shown);
      }
      expect(hash(actual)).toBe(expected[keyOf(item)]);
    });
  }

  it('has a file for each expectation', () => {
    if (isReference) writeFileSync(EXPECTED, `${JSON.stringify(made, null, 2)}\n`);
    expect(Object.keys(expected).sort()).toEqual([...new Set(cases.map(keyOf))].sort());
  });

  const inputs = readdirSync(FIXTURES).filter((name) => /^[^.]+\.xml$/.test(name));
  for (const name of inputs) {
    it(`${name}, which is made up`, () => {
      const [item] = casesOf(name, readFileSync(join(FIXTURES, name), 'utf8'));
      const path = join(FIXTURES, name.replace('.xml', '.expected.xml'));
      if (isReference) writeFileSync(path, referenceOf(item));
      const result = transform(item.sheet, input(item));
      expect(typeof result).toBe('object');
      const reference = readDocument(readFileSync(path, 'utf8'))!;
      expect(eventsOf(result as XmlDocument)).toBe(eventsOf(reference));
    });
  }

  it('are all covered, but for the one that cannot work', () => {
    const used = new Set(cases.map(({ sheet }) => sheet));
    for (const name of inputs)
      used.add(casesOf(name, readFileSync(join(FIXTURES, name), 'utf8'))[0].sheet);
    const unused = Object.keys(STYLESHEETS).filter((name) => !used.has(name));
    expect(unused).toEqual(['av1.xslt', 'commonTemplates.xsl']);
  });

  it('av1.xslt asks for a variable that nothing sets, which libxslt refuses too', () => {
    const document = readDocument('<AV1>DiveMode= 1 x\n1 2 3\n</AV1>')!;
    expect(() => transform('av1.xslt', document)).toThrow('Variable $line is not defined');
  });

  it('are those of the submodule with our patches', () => {
    const script = join(MODULE_ROOT, 'scripts/build-stylesheets.mjs');
    execFileSync(process.execPath, [script, '--check'], { stdio: 'pipe' });
  });
});

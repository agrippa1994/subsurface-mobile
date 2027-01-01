// AI-generated (Claude)
// api/import.ts: what a file is, and what becomes of the logbook it is merged into. What the
// formats hold is in import-suunto.test.ts and parse-xml.test.ts.

import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { strToU8, zipSync } from 'fflate';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { EditStep } from '../../modules/ssrf-core/src/core/api/edit-step';
import { importFile, readDives } from '../../modules/ssrf-core/src/core/api/import';
import { CoreError, takeErrors } from '../../modules/ssrf-core/src/core/errors';
import { setCoreFiles, type CoreFiles } from '../../modules/ssrf-core/src/core/host';
import { DiveLog, state } from '../../modules/ssrf-core/src/core/model';
import { selectSingleDive } from '../../modules/ssrf-core/src/core/selection';
import { runSteps } from '../../modules/ssrf-core/src/core/steps';
import { DIVES_DIR, fixture, tempDir } from '../harness/fixtures';
import { savedLog } from './saved-log';

beforeAll(() => {
  const unused = () => {
    throw new Error('an import only reads');
  };
  const files: CoreFiles = {
    read: (path) => new Uint8Array(readFileSync(path)),
    write: unused,
    createFolder: unused,
    rename: unused,
    copy: unused,
    remove: unused,
    exists: unused,
  };
  setCoreFiles(files);
});

beforeEach(() => {
  state.log = new DiveLog();
  selectSingleDive(null);
  takeErrors();
});

/** What the history is told, in order, with the number of dives at that time. */
const history: [string, number][] = [];
const recorder = {
  begin: () => void history.push(['begin', state.log.dives.length]),
  keep: () => void history.push(['keep', state.log.dives.length]),
  keepAll: () => void history.push(['keepAll', state.log.dives.length]),
};
const run = (args: Record<string, unknown>) => runSteps(importFile(args, new EditStep(recorder)));
const importFixture = (name: string) => run({ path: fixture(name) });
const importBytes = (bytes: Uint8Array) => run({ base64: Buffer.from(bytes).toString('base64') });

describe('importFile', () => {
  it.each([
    ['TestDiveDM4.db', 1],
    ['TestDiveDM5.db', 4],
    ['TestDiveDM3.SDE', 1],
    ['TestDiveDivelogsDE.DLD', 1],
    ['suunto_ocean_air.json', 1],
    ['Dive_2013-02-02-1614.xml', 1],
    ['test29.xml', 4],
  ])('tells by its contents what %s is, and merges it the second time', (name, count) => {
    const bytes = readFileSync(fixture(name));
    expect(importBytes(bytes)).toMatchObject({ added: count, merged: 0, failed: 0, dives: count });
    const first = savedLog(state.log);
    expect(importBytes(bytes)).toMatchObject({ added: 0, merged: count, failed: 0, dives: count });
    if (name !== 'test29.xml') expect(savedLog(state.log)).toBe(first);
  });

  it('adds to the dives that are there', () => {
    importFixture('TestDiveDM4.db');
    const reply = importFixture('suunto_eon_core_nitrox.json');
    expect(reply).toEqual({ added: 1, merged: 0, failed: 0, dives: 2, sites: 0 });
    // SAC and the like are computed for it. What they are comes from the C++ core.
    expect(state.log.dives[1]).toMatchObject({ sac: 12705, otu: 37 });
  });

  it('leaves the logbook alone until it has read the whole file', () => {
    importFixture('TestDiveDM4.db');
    const before = savedLog(state.log);
    history.length = 0;
    const steps = importFile(
      { path: fixture('suunto_nautic_sidemount.json') },
      new EditStep(recorder),
    );
    let count = 0;
    for (;;) {
      const step = steps.next();
      if (step.done) break;
      count += 1;
      expect(savedLog(state.log)).toBe(before);
      expect(history).toEqual([]);
    }
    // 4,740 samples.
    expect(count).toBeGreaterThan(10);
    expect(history).toEqual([
      ['begin', 1],
      ['keepAll', 1],
    ]);
    expect(state.log.dives).toHaveLength(2);
  });
});

describe('a Suunto DM4 XML export', () => {
  it('has the samples of its blobs', () => {
    importFixture('Dive_2013-02-02-1614.xml');
    const { samples } = state.log.dives[0].dcs[0];
    expect(samples.length).toBe(177);
    expect(samples.time.get(176)).toBe(3520);
    expect(samples.temperature.get(0)).toBeGreaterThan(290000);
    expect(samples.pressure[0].get(0)).toBe(206520);
  });

  it('is refused if they are not base64', () => {
    const text = readFileSync(fixture('Dive_2013-02-02-1614.xml'), 'utf8');
    const broken = text.replace('<ProfileBlob>', '<ProfileBlob>!');
    expect(broken).not.toBe(text);
    expect(() => importBytes(strToU8(broken))).toThrow('invalid base64 input');
  });
});

describe('an archive', () => {
  const dive = strToU8("<divelog><dive number='1' date='2020-01-02' time='03:04:05'/></divelog>");

  it('counts what cannot be read, and leaves out pictures', () => {
    const bytes = zipSync({
      'a.xml': dive,
      'b.xml': strToU8('<divelog>'),
      'pictures/c.jpg': strToU8('no dive'),
    });
    expect(importBytes(bytes)).toMatchObject({ added: 1, failed: 1, dives: 1 });
    expect(takeErrors()).toEqual(["Failed to parse '<buffer>/b.xml'"]);
  });

  it('is refused if nothing in it can be read', () => {
    expect(() => importBytes(zipSync({ 'b.xml': strToU8('<divelog>') }))).toThrow(
      new CoreError('no file in <buffer> could be parsed'),
    );
    expect(() => importBytes(zipSync({}))).toThrow(
      new CoreError('archive contains no files: <buffer>'),
    );
    expect(() => importBytes(zipSync({ 'pictures/c.jpg': dive }))).toThrow(
      new CoreError('no dives found in <buffer>'),
    );
  });
});

describe('what is no dive log', () => {
  it.each([
    ['', 'empty file: <buffer>'],
    ['  {"hello": "world"}', 'no Suunto dive found in <buffer>'],
    ['SQLite format 3', 'unrecognized database schema (expected Suunto DM4 or DM5): <buffer>'],
    ['Dive,Date\n1,2', 'failed to parse <buffer>'],
    ['<recipe/>', 'no dives found in <buffer>'],
    ['PK\u0003\u0004', 'malformed zip archive: shorter than an end-of-central-directory record'],
  ])('%j is refused and changes nothing', (text, message) => {
    importFixture('TestDiveDM4.db');
    const before = savedLog(state.log);
    history.length = 0;
    expect(() => importBytes(strToU8(text))).toThrow(message);
    expect(savedLog(state.log)).toBe(before);
    expect(history).toEqual([]);
  });

  it('is refused if there is no such file', () => {
    expect(() => run({ path: join(DIVES_DIR, 'none.xml') })).toThrow('cannot open');
    expect(() => run({})).toThrow("expected either 'path' or 'base64'");
  });
});

describe('a damaged file', () => {
  it.each([
    'TestDiveDM4.db',
    'TestDiveDM5.db',
    'TestDiveDM3.SDE',
    'TestDiveDivelogsDE.DLD',
    'suunto_eon_core_nitrox.json',
    'Dive_2013-02-02-1614.xml',
  ])('of %s gives dives or an error', (name) => {
    const good = readFileSync(fixture(name));
    for (let i = 0; i < 150; i += 1) {
      const at = (i * 104729) % good.length;
      let bytes = Uint8Array.from(good);
      if (i % 3 === 0) bytes = bytes.slice(0, at);
      else bytes[at] ^= 1 << (i % 8);
      try {
        runSteps(readDives(bytes, name, new DiveLog()));
      } catch (error) {
        // Nothing that went wrong in the program itself, as a TypeError would be.
        const { constructor } = error as Error;
        expect([CoreError, Error], (error as Error).stack).toContain(constructor);
      }
    }
  });
});

describe('a file on disk', () => {
  it('is named in the message', () => {
    const path = join(tempDir('ssrf-import-'), 'notes.json');
    writeFileSync(path, '{"hello":"world"}');
    expect(() => run({ path })).toThrow(new CoreError(`no Suunto dive found in ${path}`));
  });
});

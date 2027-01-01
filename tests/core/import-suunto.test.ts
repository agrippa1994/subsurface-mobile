// AI-generated (Claude)
// The importers of Suunto's files. Ported from subsurface/tests/testparse.cpp: testParseDM4,
// testParseDM5, testParseDLD, importSuuntoJsonNautic, importSuuntoJsonNauticMultigas,
// importSuuntoJsonEonCore, importSuuntoJsonOcean and importSuuntoJsonOceanNoFit. Each writes the
// log it read and compares with the .xml beside the file, line by line and trimmed, as
// FILE_COMPARE does, but for the length too.
//
// Left out, for what this app does not read: importSuuntoJsonOceanWithFit and the other cases
// with a FIT file (patch 0007), testParseShearwaterCloud*, testParseNewFormat, testParseHUDC,
// testImportOSTCTools, and the CSV cases. The XML cases are in parse-xml.test.ts.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { beforeEach, describe, expect, it } from 'vitest';

import { readDives } from '../../modules/ssrf-core/src/core/api/import';
import { CoreError, takeErrors } from '../../modules/ssrf-core/src/core/errors';
import { isGaschange } from '../../modules/ssrf-core/src/core/event';
import { DiveMode } from '../../modules/ssrf-core/src/core/gas';
import { suuntoJsonImport } from '../../modules/ssrf-core/src/core/import-suunto-json';
import { DiveLog, type Dive } from '../../modules/ssrf-core/src/core/model';
import { runSteps } from '../../modules/ssrf-core/src/core/steps';
import { fixture, tempDir } from '../harness/fixtures';
import { savedLog } from './saved-log';

function read(bytes: Uint8Array, name = 'the file'): DiveLog {
  const log = new DiveLog();
  runSteps(readDives(bytes, name, log));
  return log;
}

const lines = (text: string) => text.split('\n').map((line) => line.trim());

function expectAsReference(log: DiveLog, reference: string): void {
  expect(lines(savedLog(log))).toEqual(lines(readFileSync(fixture(reference), 'utf8')));
}

beforeEach(() => {
  takeErrors();
});

describe('testparse.cpp', () => {
  it.each([
    ['testParseDM4', 'TestDiveDM4.db', 'TestDiveDM4.xml'],
    ['testParseDM5', 'TestDiveDM5.db', 'TestDiveDM5.xml'],
    ['testParseDLD', 'TestDiveDivelogsDE.DLD', 'TestDiveDivelogsDE.xml'],
    ['importSuuntoJsonNautic', 'suunto_nautic_sidemount.json', 'suunto_nautic_sidemount.xml'],
    ['importSuuntoJsonEonCore', 'suunto_eon_core_nitrox.json', 'suunto_eon_core_nitrox.xml'],
  ])('%s', (_case, file, reference) => {
    expectAsReference(read(readFileSync(fixture(file))), reference);
    expect(takeErrors()).toEqual([]);
  });

  it('importSuuntoJsonNauticMultigas', () => {
    const log = read(readFileSync(fixture('suunto_nautic_multigas.json')));
    expect(log.dives).toHaveLength(1);
    const [dive] = log.dives;
    expect(dive.cylinders).toHaveLength(3);

    // Air in the first. The second is set on the computer, and not reported.
    expect(dive.cylinders[0]).toMatchObject({
      gasmix: { o2: 0 },
      size: 12000,
      workingpressure: 200000,
      start: 200000,
    });
    expect(dive.cylinders[1]).toMatchObject({ gasmix: { o2: 0 }, size: 0 });
    expect(dive.cylinders[2]).toMatchObject({
      gasmix: { o2: 500 },
      size: 11000,
      workingpressure: 232000,
      start: 232000,
    });
    const change = dive.dcs[0].events.find((event) => event.time === 454 && isGaschange(event));
    expect(change?.gasIndex).toBe(2);

    expectAsReference(log, 'suunto_nautic_multigas.xml');
  });

  it('importSuuntoJsonOcean', () => {
    const log = read(readFileSync(fixture('suunto_ocean_air.json')));
    expect(log.dives).toHaveLength(1);
    expect(log.dives[0].dcs[0].when).toBe(log.dives[0].when);
    expectAsReference(log, 'suunto_ocean_air.xml');
  });

  it('importSuuntoJsonOceanNoFit', () => {
    const log = new DiveLog();
    const text = readFileSync(fixture('suunto_ocean_air.json'), 'utf8');
    expect(runSteps(suuntoJsonImport(text, log))).toBe(1);
    expectAsReference(log, 'suunto_ocean_air.xml');
  });
});

// --- Databases made here -------------------------------------------------------------------

const TICKS_2020 = BigInt('637134336000000000');
const WHEN_2020 = 1577836800;

type Values = Record<string, null | number | bigint | string | Uint8Array>;

/** An empty DM database with the indexes of a real one, and rows put into it. */
class SuuntoDatabase {
  private readonly path = join(tempDir('ssrf-dm-'), 'dm.db');
  private readonly db = new DatabaseSync(this.path, { enableForeignKeyConstraints: false });

  constructor(version: 'DM4' | 'DM5', encoding = 'UTF-8') {
    this.db.exec(`pragma encoding = '${encoding}'`);
    const source = new DatabaseSync(fixture(`TestDive${version}.db`), { readOnly: true });
    const statements = source
      .prepare("select sql from sqlite_master where sql is not null and name not like 'sqlite_%'")
      .all() as { sql: string }[];
    for (const { sql } of statements) this.db.exec(sql);
    source.close();
  }

  add(table: string, row: Values): this {
    const names = Object.keys(row);
    const places = names.map(() => '?').join();
    const insert = this.db.prepare(`insert into ${table} (${names.join()}) values (${places})`);
    insert.run(...Object.values(row));
    return this;
  }

  dive(id: number, more: Values = {}): this {
    return this.add('Dive', {
      DiveId: id,
      StartTime: TICKS_2020 + BigInt(id) * BigInt(864000000000),
      Duration: 60,
      DiveTime: 50,
      Mode: 0,
      MaxDepth: 12.5,
      SampleInterval: 20,
      StartTemperature: 25,
      BottomTemperature: 21,
      EndTemperature: 22,
      SourceSerialNumber: 1234567,
      Source: 'Suunto D6i',
      ...more,
    });
  }

  read(): Dive[] {
    this.db.close();
    return read(readFileSync(this.path)).dives;
  }
}

const floats = (...values: number[]) => new Uint8Array(Float32Array.from(values).buffer);
const ints = (...values: number[]) => new Uint8Array(Int32Array.from(values).buffer);

const depths = (dive: Dive) => {
  const { samples } = dive.dcs[0];
  return Array.from({ length: samples.length }, (_, i) => samples.depth.get(i));
};
const temperatures = (dive: Dive) => {
  const { samples } = dive.dcs[0];
  return Array.from({ length: samples.length }, (_, i) => samples.temperature.get(i));
};
const pressures = (dive: Dive) => {
  const { samples } = dive.dcs[0];
  return Array.from({ length: samples.length }, (_, i) => samples.pressure[0].get(i));
};

describe('a DM4 database', () => {
  const profile = {
    ProfileBlob: floats(1.5, 12.5, 3),
    TemperatureBlob: Uint8Array.from([25, 21, 22]),
    PressureBlob: ints(200000, 150000, 100000),
  };

  it('has the profile in three blobs', () => {
    const [dive] = new SuuntoDatabase('DM4')
      .dive(1, { ...profile, Note: '  a note \n', SurfacePressure: 1 })
      .add('DiveMixture', { DiveId: 1, Oxygen: 32, Helium: 10, Size: 12 })
      .read();
    expect(dive.when).toBe(WHEN_2020 + 86400);
    expect(dive.notes).toBe('a note');
    expect(dive.dcs[0].surfacePressure).toBe(1000);
    expect(depths(dive)).toEqual([1500, 12500, 3000]);
    expect(temperatures(dive)).toEqual([298150, 294150, 295150]);
    expect(pressures(dive)).toEqual([200000, 150000, 100000]);
    expect(dive.cylinders).toHaveLength(1);
    expect(dive.cylinders[0]).toMatchObject({ size: 12000, gasmix: { o2: 320, he: 100 } });
  });

  it('has a time of .NET, which no double holds', () => {
    const [dive] = new SuuntoDatabase('DM4')
      .dive(1, { ...profile, StartTime: TICKS_2020 - BigInt(1) })
      .add('DiveMixture', { DiveId: 1 })
      .read();
    expect(dive.when).toBe(WHEN_2020 - 1);
  });

  it('ends the profile where the blobs end', () => {
    const [dive] = new SuuntoDatabase('DM4')
      .dive(1, { ...profile, Duration: 600, DiveTime: 600, PressureBlob: ints(200000) })
      .add('DiveMixture', { DiveId: 1 })
      .read();
    expect(depths(dive)).toEqual([1500, 12500, 3000]);
    expect(pressures(dive)).toEqual([200000, 0, 0]);
  });

  it('takes no dive that has no mixture, and orders events by time and type', () => {
    const dives = new SuuntoDatabase('DM4')
      .dive(1, profile)
      .dive(2, profile)
      .add('DiveMixture', { DiveId: 2 })
      .add('Mark', { DiveId: 2, MarkTime: 40, Type: 258, Heading: null })
      .add('Mark', { DiveId: 2, MarkTime: 20, Type: 258, Heading: 90 })
      .add('Mark', { DiveId: 2, MarkTime: 20, Type: 1, Heading: null })
      .add('Mark', { DiveId: 2, MarkTime: 50, Type: 999, Heading: null })
      .add('Mark', { DiveId: 1, MarkTime: 20, Type: 3, Heading: null })
      .add('DiveTag', { DiveId: 2, Text: 'wreck' })
      .add('DiveTag', { DiveId: 2, Text: 'boat' })
      .read();
    expect(dives.map((dive) => dive.number)).toEqual([2]);
    const events = dives[0].dcs[0].events.map(({ time, name, value }) => [time, name, value]);
    expect(events).toEqual([
      [20, 'heading', 90],
      [20, 'safety stop (mandatory)', 0],
      [40, 'bookmark', 0],
      [50, 'unknown', 999],
    ]);
    expect(dives[0].tags).toEqual(['boat', 'wreck']);
  });

  it.each(['UTF-16le', 'UTF-16be'])('reads %s', (encoding) => {
    const [dive] = new SuuntoDatabase('DM4', encoding)
      .dive(1, { ...profile, Note: 'Hälvälä' })
      .add('DiveMixture', { DiveId: 1 })
      .read();
    expect(dive.notes).toBe('Hälvälä');
    expect(depths(dive)).toEqual([1500, 12500, 3000]);
  });
});

describe('a DM5 database', () => {
  /** One sample of the blob of `version`. */
  function block(version: number, size: number, depth: number, mbar: number, celsius: number) {
    const bytes = new Uint8Array(size);
    const view = new DataView(bytes.buffer);
    bytes[0] = version;
    view.setFloat32(3, depth, true);
    view.setUint32(7, mbar, true);
    if (version >= 4) view.setFloat32(11, celsius, true);
    else bytes[11] = celsius;
    return [...bytes];
  }

  it.each([
    [1, 16],
    [2, 19],
    [3, 23],
    [4, 26],
    [5, 30],
  ])('reads version %i of the samples', (version, size) => {
    const celsius = version >= 4 ? 20.25 : 20;
    const [dive] = new SuuntoDatabase('DM5')
      .dive(1, {
        SampleBlob: Uint8Array.from([
          ...block(version, size, 1.5, 200000, celsius),
          ...block(version, size, 12.5, 400000, version >= 4 ? 21 : 0x7f),
          ...block(version, size, 3, 100000, 22),
        ]),
      })
      .add('DiveMixture', { DiveId: 1 })
      .read();
    expect(depths(dive)).toEqual([1500, 12500, 3000]);
    // A pressure too high to be one and a temperature of 0x7f are not there.
    expect(pressures(dive)).toEqual([200000, 0, 100000]);
    expect(temperatures(dive)).toEqual(
      version >= 4 ? [293400, 294150, 295150] : [293150, 0, 295150],
    );
  });

  it('may have a profile of DM4', () => {
    const [dive] = new SuuntoDatabase('DM5')
      .dive(1, { ProfileBlob: floats(1, 2, 3) })
      .add('DiveMixture', { DiveId: 1 })
      .read();
    expect(depths(dive)).toEqual([1000, 2000, 3000]);
  });

  it('has several cylinders, gas changes, modes and deleted dives', () => {
    const dives = new SuuntoDatabase('DM5')
      .dive(1, { Deleted: 1 })
      .dive(2, { Mode: 5, SourceSerialNumber: null, SerialNumber: '4294967295' })
      .dive(3)
      .add('DiveMixture', { DiveId: 2, Oxygen: 21, Size: 0, StartPressure: 200000 })
      .add('DiveMixture', { DiveId: 2, Oxygen: 50, Helium: 20, Size: 7, StartPressure: 400000 })
      .add('DiveGasChange', { DiveMixtureId: 2, GasChangeTime: 30 })
      .add('DiveGasChange', { DiveMixtureId: 1, GasChangeTime: 45 })
      .add('DiveGasChange', { DiveMixtureId: 1, GasChangeTime: 0 })
      .read();
    expect(dives.map((dive) => dive.number)).toEqual([2, 3]);
    const [dive, plain] = dives;
    expect(dive.dcs[0]).toMatchObject({
      divemode: DiveMode.CCR,
      deviceid: 4294967295,
      model: 'Suunto D6i',
    });
    // A size of 0 is shown as 12 l by DM5 itself.
    expect(dive.cylinders[0]).toMatchObject({ size: 12000, start: 200000 });
    expect(dive.cylinders[1]).toMatchObject({ size: 7000, start: 0, gasmix: { o2: 500, he: 200 } });
    const events = dive.dcs[0].events.filter(isGaschange);
    expect(events.map(({ time, gasMix }) => [time, gasMix.o2, gasMix.he])).toEqual([
      [0, 0, 0],
      [30, 500, 200],
      [45, 0, 0],
    ]);
    expect(plain.cylinders).toHaveLength(0);
    expect(plain.dcs[0].divemode).toBe(DiveMode.OC);
  });
});

describe('a database of something else', () => {
  it('is refused', () => {
    const bytes = readFileSync(fixture('TestDiveShearwaterCloud.db'));
    expect(() => read(bytes, 'shearwater.db')).toThrow(
      new CoreError('unrecognized database schema (expected Suunto DM4 or DM5): shearwater.db'),
    );
  });

  it('is refused if a table is missing', () => {
    const path = join(tempDir('ssrf-dm-'), 'dm.db');
    const db = new DatabaseSync(path);
    db.exec('create table Dive (DiveId integer primary key, SampleBlob blob)');
    db.close();
    expect(() => read(readFileSync(path), 'dm.db')).toThrow(
      new CoreError('failed to import dm.db'),
    );
  });
});

describe('the JSON of the Suunto app', () => {
  const at = (ms: number) => new Date(Date.UTC(2026, 0, 2, 3, 4, 5) + ms).toISOString();
  const time = (ms: number) => at(ms).replace('Z', '+00:00');
  const dive = (samples: object[], header: object = {}, device = 'Vaasa') =>
    JSON.stringify({
      DeviceLog: {
        Header: {
          ActivityType: 51,
          DateTime: '2026-01-02T05:04:05.000+02:00',
          Device: { Name: device, SerialNumber: '42', Info: { SW: '1.2', HW: 'x' } },
          ...header,
        },
        Samples: samples,
      },
    });
  const start = { TimeISO8601: time(0), DiveEvents: { DiveStatus: true } };

  function parse(text: string): Dive | undefined {
    const log = new DiveLog();
    const count = runSteps(suuntoJsonImport(text, log));
    expect(log.dives).toHaveLength(count);
    return log.dives[0];
  }

  it('tells the local time and its offset', () => {
    const parsed = parse(dive([start]))!;
    expect(parsed.when).toBe(Date.UTC(2026, 0, 2, 5, 4, 5) / 1000);
    expect(parsed.dcs[0]).toMatchObject({
      timezoneOffset: 7200,
      model: 'Suunto Nautic',
      serial: '42',
      fwVersion: '1.2',
    });
    expect(parsed.cylinders).toHaveLength(1);
    const west = parse(dive([start], { DateTime: '2026-01-02T05:04:05.000-03:30' }))!;
    expect(west.dcs[0].timezoneOffset).toBe(-12600);
  });

  it('takes the closest temperature within 15 seconds, and of two the first', () => {
    const closestTo = (ms: number) =>
      temperatures(
        parse(
          dive([
            start,
            { TimeISO8601: time(4000), Temperature: 290 },
            { TimeISO8601: time(6000), Temperature: 291 },
            { TimeISO8601: time(6000), Temperature: 292 },
            { TimeISO8601: time(ms), Depth: 10 },
          ]),
        )!,
      )[0];
    expect([1000, 5000, 7000, 20999, 21000].map(closestTo)).toEqual([
      290000, 290000, 291000, 291000, 0,
    ]);
    // Out of order, the first in the file wins as well.
    const unordered = parse(
      dive([
        start,
        { TimeISO8601: time(6000), Temperature: 291 },
        { TimeISO8601: time(4000), Temperature: 290 },
        { TimeISO8601: time(5000), Depth: 10 },
      ]),
    )!;
    expect(temperatures(unordered)).toEqual([291000]);
  });

  it('has one sample a second, and none from before the dive', () => {
    const parsed = parse(
      dive([
        start,
        ...[-5000, 1000, 1400, 2000].map((ms, i) => ({ TimeISO8601: time(ms), Depth: i + 1 })),
        { Depth: 50 },
        { TimeISO8601: 'yesterday', Depth: 50 },
      ]),
    )!;
    expect(depths(parsed)).toEqual([2000, 4000]);
  });

  it('reads the pressure of each tank of a gas', () => {
    const cylinders = [{ GasNumber: 0, Pressure: null, Pressure2: 2e7, Pressure3: 1e7 }];
    const parsed = parse(
      dive([start, { TimeISO8601: time(1000), Depth: 5, Cylinders: cylinders }]),
    )!;
    const { samples } = parsed.dcs[0];
    expect(parsed.cylinders).toHaveLength(3);
    expect(samples.pressure.slice(0, 2).map((slot) => slot.get(0))).toEqual([200000, 100000]);
    expect(samples.sensor.slice(0, 2).map((slot) => slot.get(0))).toEqual([1, 2]);
  });

  it('does not make as many cylinders as a damaged gas number says', () => {
    const cylinders = [{ GasNumber: 2000000000, Pressure: 2e7, Ventilation: 0.0003 }];
    const parsed = parse(
      dive([
        start,
        {
          TimeISO8601: time(1000),
          Depth: 5,
          Cylinders: cylinders,
          DiveEvents: { GasSwitch: { GasNumber: 1900000000 } },
        },
      ]),
    )!;
    expect(parsed.cylinders.length).toBeLessThan(3);
  });

  it('is no dive if it is anything else', () => {
    for (const text of [
      '{"DeviceLog":',
      '[]',
      '{}',
      '{"DeviceLog":{}}',
      dive([], { ActivityType: 1 }),
      dive([], { ActivityType: '51' }),
    ]) {
      expect(parse(text)).toBeUndefined();
      expect(takeErrors()).toEqual([]);
    }
    expect(parse('{"DeviceLog":{"Samples":[]}}')).toBeUndefined();
    expect(takeErrors()).toEqual(['Suunto JSON: DeviceLog present but Header is missing']);
  });

  it('survives values of the wrong type', () => {
    const odd = [null, 1, 'x', [], {}, true];
    for (const value of odd) {
      const sample = { TimeISO8601: time(1000), Depth: value, Cylinders: value, Events: [value] };
      const header = { Depth: value, Diving: value, Temperature: value, Notes: value };
      expect(parse(dive([start, sample, { DiveEvents: value }], header))).toBeDefined();
    }
  });
});

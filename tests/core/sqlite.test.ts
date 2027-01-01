// AI-generated (Claude)
// The reader of SQLite files against SQLite itself: node:sqlite writes the databases and says
// what is in them.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';

import {
  SqliteDatabase,
  SqliteError,
  type SqlValue,
} from '../../modules/ssrf-core/src/core/sqlite';
import { fixture, tempDir } from '../harness/fixtures';

/** The file that `statements` make. */
function make(build: (db: DatabaseSync) => void, ...pragmas: string[]): Uint8Array {
  const path = join(tempDir('ssrf-sqlite-'), 'test.db');
  const db = new DatabaseSync(path);
  for (const pragma of pragmas) db.exec(`pragma ${pragma}`);
  build(db);
  db.close();
  return readFileSync(path);
}

function tableRows(bytes: Uint8Array, name: string): SqlValue[][] {
  const table = new SqliteDatabase(bytes).table(name);
  if (!table) throw new Error(`no table ${name}`);
  return [...table.rows()];
}

/** What SQLite reads. An integer is a bigint there, and a number here while it fits. */
function expected(path: string, sql: string): SqlValue[][] {
  const db = new DatabaseSync(path, { readOnly: true });
  const statement = db.prepare(sql);
  statement.setReadBigInts(true);
  const rows = statement.all() as Record<string, SqlValue>[];
  db.close();
  return rows.map((row) =>
    Object.values(row).map((value) =>
      typeof value === 'bigint' && Number.isSafeInteger(Number(value)) ? Number(value) : value,
    ),
  );
}

const plain = (rows: SqlValue[][]) =>
  rows.map((row) => row.map((value) => (value instanceof Uint8Array ? [...value] : value)));

describe('the databases of Suunto DM', () => {
  it.each([
    'TestDiveDM4.db',
    'TestDiveDM5.db',
    'TestDiveSeacSync.db',
    'TestDiveShearwaterCloud.db',
    'TestDiveShearwaterCloudAI.db',
    'TestDivingLog4.1.1.sql',
  ])('reads every table of %s as SQLite does', (name) => {
    const path = fixture(name);
    const database = new SqliteDatabase(readFileSync(path));
    const tables = expected(
      path,
      "select name from sqlite_master where type = 'table' and name not like 'sqlite_%' " +
        "and sql not like '%virtual%'",
    );
    expect(tables.length).toBeGreaterThan(0);
    for (const [table] of tables) {
      const found = database.table(String(table));
      expect(found, String(table)).toBeDefined();
      expect(plain([...found!.rows()]), String(table)).toEqual(
        plain(expected(path, `select * from "${table}" order by rowid`)),
      );
    }
  });
});

describe('records', () => {
  it('reads every kind of value', () => {
    const values: SqlValue[] = [
      ...[0, 1, -1, 127, -128, 128, 32767, -32768, 8388607, -8388608, 2147483647],
      ...[-2147483648, 140737488355327, -140737488355328, 9007199254740991],
      ...[BigInt('9223372036854775807'), BigInt('-9223372036854775808')],
      ...[634953824480000000, 1.5, -0.1, 1e300, null, '', 'Hälvälä', 'a\u{1f42c}b'],
      ...[new Uint8Array([]), new Uint8Array([0, 255, 1])],
    ].map((value) => (value === 634953824480000000 ? BigInt('634953824480000000') : value));
    const bytes = make((db) => {
      db.exec('create table t (v)');
      const insert = db.prepare('insert into t values (?)');
      for (const value of values) insert.run(value);
    });
    expect(plain(tableRows(bytes, 'T'))).toEqual(plain(values.map((value) => [value])));
  });

  it.each(['UTF-8', 'UTF-16le', 'UTF-16be'])('reads text in %s', (encoding) => {
    const long = 'Blåhaj und Dörte 海 \u{1f42c} '.repeat(700);
    const bytes = make((db) => {
      db.exec('create table t (a text, b text)');
      db.prepare('insert into t values (?, ?)').run('Ä', long);
    }, `encoding = '${encoding}'`);
    expect(tableRows(bytes, 't')).toEqual([['Ä', long]]);
  });

  it.each([512, 1024, 4096, 65536])('follows overflow pages of %i bytes', (size) => {
    const lengths = Array.from({ length: 40 }, (_, i) => Math.floor(size / 20) * i + i);
    lengths.push(size - 36, size - 35, size - 34, size, 3 * size + 7);
    const bytes = make((db) => {
      db.exec('create table t (id integer primary key, v blob, after text)');
      const insert = db.prepare('insert into t (v, after) values (?, ?)');
      for (const length of lengths) {
        insert.run(
          Uint8Array.from({ length }, (_, i) => (i * 7 + length) & 255),
          `end ${length}`,
        );
      }
    }, `page_size = ${size}`);
    const rows = tableRows(bytes, 't');
    expect(rows.map((row) => (row[1] as Uint8Array).length)).toEqual(lengths);
    for (const [, blob, after] of rows) {
      const length = (blob as Uint8Array).length;
      expect(after).toBe(`end ${length}`);
      expect((blob as Uint8Array).every((byte, i) => byte === ((i * 7 + length) & 255))).toBe(true);
    }
  });
});

describe('tables', () => {
  it('goes through interior pages in the order of the rowid', () => {
    const bytes = make((db) => {
      db.exec('create table t (id integer primary key, v text); begin');
      const insert = db.prepare('insert into t values (?, ?)');
      // 7919 and 20011 have no common divisor, so each id comes once.
      for (let i = 0; i < 20011; i += 1) {
        const id = (i * 7919) % 20011;
        insert.run(id - 10000, `row ${id}`);
      }
      db.exec('commit; delete from t where id % 3 = 0');
    }, 'page_size = 512');
    const ids = tableRows(bytes, 't').map((row) => row[0] as number);
    const wanted = Array.from({ length: 20011 }, (_, i) => i - 10000).filter((id) => id % 3 !== 0);
    expect(ids).toEqual(wanted);
  });

  it('knows which column is the rowid', () => {
    const bytes = make((db) => {
      db.exec(`
        create table inline (a text, id INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT);
        create table apart (id integer, a text, constraint pk primary key (id));
        create table other (id int primary key, a text);
        create table pair (id integer, a integer, primary key (id, a));
        insert into inline values ('x', 7);
        insert into apart values (8, 'y');
        insert into other values (9, 'z');
        insert into pair values (10, 11);
      `);
    });
    expect(tableRows(bytes, 'inline')).toEqual([['x', 7]]);
    expect(tableRows(bytes, 'apart')).toEqual([[8, 'y']]);
    expect(tableRows(bytes, 'other')).toEqual([[9, 'z']]);
    expect(tableRows(bytes, 'pair')).toEqual([[10, 11]]);
  });

  it('gives a column added later its default', () => {
    const bytes = make((db) => {
      db.exec(`
        create table t (a);
        insert into t values (1);
        alter table t add column [Size] DOUBLE NOT NULL DEFAULT 0;
        alter table t add column "a name" TEXT DEFAULT '12';
        alter table t add column n INTEGER DEFAULT '12';
        alter table t add column e TEXT DEFAULT "";
        alter table t add column f REAL DEFAULT -2.5;
        alter table t add column b BOOLEAN NOT NULL DEFAULT TRUE;
        alter table t add column d TEXT DEFAULT NULL;
        insert into t (a) values (2);
      `);
    });
    const database = new SqliteDatabase(bytes);
    const table = database.table('t')!;
    expect(table.columns).toEqual(['a', 'Size', 'a name', 'n', 'e', 'f', 'b', 'd']);
    expect(table.indexOf('SIZE')).toBe(1);
    expect(table.indexOf('missing')).toBe(-1);
    const added = [0, '12', 12, '', -2.5, 1, null];
    expect([...table.rows()]).toEqual([
      [1, ...added],
      [2, ...added],
    ]);
  });

  it('reads a definition with comments, and commas and parentheses in odd places', () => {
    const bytes = make((db) => {
      db.exec(`
        create table u (a primary key);
        create table t (
          a DECIMAL(10, 2) check (a in (1, 2)), -- b INTEGER, (
          /* c, d */ "x, y" varchar(10) default 'it''s ('
          , [z)] int references u (a) on delete set null,
          unique (a, "x, y")
        );
        insert into t (a) values (2);
      `);
    });
    expect(new SqliteDatabase(bytes).table('t')!.columns).toEqual(['a', 'x, y', 'z)']);
    expect(tableRows(bytes, 't')).toEqual([[2, "it's (", null]]);
  });

  it('refuses a table it cannot read', () => {
    const bytes = make((db) => {
      db.exec(`
        create table w (a text primary key) without rowid;
        create table g (a, b as (a + 1));
      `);
    });
    expect(() => tableRows(bytes, 'w')).toThrow(SqliteError);
    expect(() => tableRows(bytes, 'g')).toThrow(SqliteError);
  });
});

describe('a damaged file', () => {
  const good = readFileSync(fixture('TestDiveDM5.db'));

  /** All there is to read. Anything but a SqliteError is a failure of the test. */
  function readAll(bytes: Uint8Array): void {
    try {
      const database = new SqliteDatabase(bytes);
      for (const name of ['Dive', 'DiveMixture', 'Mark', 'DiveTag', 'DiveGasChange']) {
        Array.from(database.table(name)?.rows() ?? []);
      }
    } catch (error) {
      expect(error).toBeInstanceOf(SqliteError);
    }
  }

  it('is refused when it is cut off', () => {
    for (const length of [0, 15, 99, 100, 512, 1024, good.length - 1024]) {
      expect(() => new SqliteDatabase(good.subarray(0, length))).toThrow(SqliteError);
    }
  });

  it('is refused when it is no database', () => {
    expect(() => new SqliteDatabase(new Uint8Array(4096))).toThrow(SqliteError);
    const other = Uint8Array.from(good);
    other[17] = 3;
    expect(() => new SqliteDatabase(other)).toThrow(SqliteError);
  });

  it('comes to an end wherever a byte is wrong', () => {
    let seed = 1;
    const random = (below: number) => {
      seed = (seed * 48271) % 2147483647;
      return seed % below;
    };
    for (let i = 0; i < 3000; i += 1) {
      const bytes = Uint8Array.from(good);
      for (let flips = 1 + random(4); flips > 0; flips -= 1) {
        bytes[random(bytes.length)] = random(256);
      }
      readAll(bytes);
    }
  });

  it('is not followed in a circle', () => {
    const size = 512;
    const bytes = make((db) => {
      db.exec('create table t (v blob)');
      for (let i = 0; i < 200; i += 1) {
        db.prepare('insert into t values (?)').run(new Uint8Array(2000));
      }
    }, `page_size = ${size}`);
    // Every page an interior page of the first one, and every overflow chain its own start.
    for (let page = 1; page < bytes.length / size; page += 1) {
      const copy = Uint8Array.from(bytes);
      const view = new DataView(copy.buffer);
      view.setUint32(page * size, page + 1);
      view.setUint32(page * size + 8, 2);
      try {
        Array.from(new SqliteDatabase(copy).table('t')!.rows());
      } catch (error) {
        expect(error).toBeInstanceOf(SqliteError);
      }
    }
  });
});

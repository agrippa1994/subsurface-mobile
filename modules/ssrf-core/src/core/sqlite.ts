// AI-generated (Claude)
// Reads the tables of a SQLite 3 database out of its bytes, for the Suunto DM4 and DM5
// imports (import-suunto.ts), which C++ does with the sqlite3 library. There is no SQL here:
// a table gives its rows, in the order of their rowid, and the caller joins them.
//
// The format: https://www.sqlite.org/fileformat2.html
//
// Every page is read at most once per scan, so a file whose pages point at each other is
// refused and not followed for ever. A write-ahead log beside the file is not looked at.

/** The file is no SQLite database, is damaged, or has what is not read here. */
export class SqliteError extends Error {}

/** An integer beyond 2^53 is a bigint. */
export type SqlValue = null | number | bigint | string | Uint8Array;

const MAGIC = 'SQLite format 3\0';
const HEADER_SIZE = 100;
const LEAF_TABLE = 0x0d;
const INTERIOR_TABLE = 0x05;
/** SQLite's own limit (BTCURSOR_MAX_DEPTH). */
const MAX_DEPTH = 20;

const damaged = (): SqliteError => new SqliteError('database disk image is malformed');

type Encoding = 'utf-8' | 'utf-16le' | 'utf-16be';
const ENCODINGS: Encoding[] = ['utf-8', 'utf-8', 'utf-16le', 'utf-16be'];

export class SqliteDatabase {
  /** By name in lower case. */
  private readonly tables = new Map<string, SqliteTable>();
  readonly bytes: Uint8Array;
  readonly view: DataView;
  readonly pageSize: number;
  /** What a page holds without the space reserved at its end. */
  readonly usableSize: number;
  readonly pageCount: number;
  private readonly encoding: Encoding;
  private readonly utf8 = new TextDecoder();

  /** Throws unless the schema can be read. */
  constructor(file: Uint8Array) {
    let bytes = file;
    if (bytes.length < HEADER_SIZE || !looksLikeSqlite(bytes) || bytes[15] !== 0) {
      throw new SqliteError('file is not a database');
    }
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const size = this.view.getUint16(16);
    this.pageSize = size === 1 ? 65536 : size;
    this.usableSize = this.pageSize - bytes[20];
    if (
      this.pageSize < 512 ||
      (this.pageSize & (this.pageSize - 1)) !== 0 ||
      this.usableSize < 480 ||
      // The version it takes to read the file, and the fractions of a page a cell may fill.
      bytes[19] > 2 ||
      bytes[21] !== 64 ||
      bytes[22] !== 32 ||
      bytes[23] !== 32
    ) {
      throw new SqliteError('file is not a database');
    }
    this.pageCount = Math.ceil(bytes.length / this.pageSize);
    if (bytes.length % this.pageSize !== 0) {
      // What is missing of the last page reads as zeros.
      bytes = new Uint8Array(this.pageCount * this.pageSize);
      bytes.set(file);
      this.view = new DataView(bytes.buffer);
    }
    this.bytes = bytes;
    // The header's own count is good only if the same version wrote both it and the file.
    const declared = this.view.getUint32(28);
    const current = this.view.getUint32(24) === this.view.getUint32(92);
    if (current && declared > this.pageCount) throw damaged();
    if (this.view.getUint32(44) > 4) throw new SqliteError('unsupported file format');
    this.encoding = ENCODINGS[this.view.getUint32(56) & 3];

    for (const row of scanTable(this, 1)) {
      const [type, name, , root, sql] = row.values;
      if (type !== 'table' || typeof name !== 'string' || typeof sql !== 'string') continue;
      if (typeof root !== 'number') continue;
      const key = name.toLowerCase();
      if (!this.tables.has(key)) this.tables.set(key, new SqliteTable(this, name, root, sql));
    }
  }

  /** Undefined if there is none of that name, whatever its case. */
  table(name: string): SqliteTable | undefined {
    return this.tables.get(name.toLowerCase());
  }

  decodeText(bytes: Uint8Array): string {
    if (this.encoding === 'utf-8') return this.utf8.decode(bytes);
    const low = this.encoding === 'utf-16le' ? 0 : 1;
    const parts: string[] = [];
    let units: number[] = [];
    for (let i = 0; i + 1 < bytes.length; i += 2) {
      units.push(bytes[i + low] | (bytes[i + 1 - low] << 8));
      if (units.length === 4096) {
        parts.push(String.fromCharCode(...units));
        units = [];
      }
    }
    parts.push(String.fromCharCode(...units));
    return parts.join('');
  }
}

export function looksLikeSqlite(bytes: Uint8Array): boolean {
  for (let i = 0; i < MAGIC.length - 1; i += 1) {
    if (bytes[i] !== MAGIC.charCodeAt(i)) return false;
  }
  return true;
}

export class SqliteTable {
  private definition: TableDefinition | undefined;

  constructor(
    private readonly database: SqliteDatabase,
    readonly name: string,
    private readonly root: number,
    /** The statement that made it, as ALTER TABLE has changed it since. */
    readonly sql: string,
  ) {}

  /** The names, in the order of `select *`. */
  get columns(): string[] {
    return this.define().columns.map((column) => column.name);
  }

  /** Where in a row the column is, whatever its case. -1 if there is none. */
  indexOf(column: string): number {
    const wanted = column.toLowerCase();
    return this.define().columns.findIndex(({ name }) => name.toLowerCase() === wanted);
  }

  /** Every row, by rowid. Each has a value for every column. */
  *rows(): Generator<SqlValue[], void, void> {
    const { columns, rowidColumn } = this.define();
    for (const { rowid, values } of scanTable(this.database, this.root)) {
      const row = values.slice(0, columns.length);
      // A row is as long as the table was when it was written.
      for (let i = row.length; i < columns.length; i += 1) row.push(columns[i].fallback);
      if (rowidColumn >= 0) row[rowidColumn] = rowid;
      yield row;
    }
  }

  private define(): TableDefinition {
    this.definition ??= parseCreateTable(this.sql);
    return this.definition;
  }
}

// --- B-trees and records -------------------------------------------------------------

type RawRow = { rowid: number | bigint; values: SqlValue[] };

function* scanTable(db: SqliteDatabase, root: number): Generator<RawRow, void, void> {
  const { bytes, view, pageSize, usableSize, pageCount } = db;
  const seen = new Uint8Array(pageCount + 1);
  /** Where page `number` starts, which nothing has pointed to before. */
  const enter = (number: number): number => {
    if (number < 1 || number > pageCount || seen[number]) throw damaged();
    seen[number] = 1;
    return (number - 1) * pageSize;
  };

  const maxLocal = usableSize - 35;
  const minLocal = Math.floor(((usableSize - 12) * 32) / 255) - 23;

  const readPayload = (size: number, at: number, end: number): Uint8Array => {
    let local = size;
    if (size > maxLocal) {
      local = minLocal + ((size - minLocal) % (usableSize - 4));
      if (local > maxLocal) local = minLocal;
    }
    if (size > bytes.length || at + local + (size > local ? 4 : 0) > end) throw damaged();
    if (size === local) return bytes.subarray(at, at + size);

    const payload = new Uint8Array(size);
    payload.set(bytes.subarray(at, at + local));
    let filled = local;
    let next = view.getUint32(at + local);
    while (filled < size) {
      const page = enter(next);
      const part = Math.min(size - filled, usableSize - 4);
      payload.set(bytes.subarray(page + 4, page + 4 + part), filled);
      filled += part;
      next = view.getUint32(page);
    }
    return payload;
  };

  /** The pages on the way from the root to where the scan is. `next` is the next cell of each. */
  const path = [{ start: enter(root), next: 0 }];
  while (path.length > 0) {
    const page = path[path.length - 1];
    const header = page.start === 0 ? HEADER_SIZE : page.start;
    const end = page.start + usableSize;
    const kind = bytes[header];
    const cells = view.getUint16(header + 3);
    const interior = kind === INTERIOR_TABLE;
    if (!interior && kind !== LEAF_TABLE) throw damaged();
    const pointers = header + (interior ? 12 : 8);
    if (pointers + cells * 2 > end) throw damaged();

    if (interior) {
      if (page.next > cells) {
        path.pop();
        continue;
      }
      let child = view.getUint32(header + 8);
      if (page.next < cells) {
        const cell = page.start + view.getUint16(pointers + page.next * 2);
        if (cell + 4 > end) throw damaged();
        child = view.getUint32(cell);
      }
      page.next += 1;
      if (path.length >= MAX_DEPTH) throw damaged();
      path.push({ start: enter(child), next: 0 });
      continue;
    }

    for (let i = 0; i < cells; i += 1) {
      const cell = page.start + view.getUint16(pointers + i * 2);
      const size = readVarint(bytes, cell, end);
      const rowid = readVarint(bytes, size.next, end);
      const payload = readPayload(Number(size.value), rowid.next, end);
      yield { rowid: rowid.value, values: readRecord(db, payload) };
    }
    path.pop();
  }
}

/** Seven bits a byte, and eight in the ninth. Two's complement, so nine bytes may be negative. */
function readVarint(
  bytes: Uint8Array,
  at: number,
  end: number,
): { value: number | bigint; next: number } {
  let value = 0;
  for (let i = 0; i < 8; i += 1) {
    if (at + i >= end) throw damaged();
    const byte = bytes[at + i];
    // Seven times seven bits are 49, which a double holds.
    if (i === 7) {
      const high = BigInt(value) * BigInt(128) + BigInt(byte & 0x7f);
      if (byte < 0x80) return { value: plain(high), next: at + 8 };
      if (at + 8 >= end) throw damaged();
      const all = high * BigInt(256) + BigInt(bytes[at + 8]);
      return { value: plain(BigInt.asIntN(64, all)), next: at + 9 };
    }
    value = value * 128 + (byte & 0x7f);
    if (byte < 0x80) return { value, next: at + i + 1 };
  }
  throw damaged();
}

/** A number if it is one exactly. */
function plain(value: bigint): number | bigint {
  const number = Number(value);
  return Number.isSafeInteger(number) ? number : value;
}

function readRecord(db: SqliteDatabase, payload: Uint8Array): SqlValue[] {
  const view = new DataView(payload.buffer, payload.byteOffset, payload.byteLength);
  const header = readVarint(payload, 0, payload.length);
  const headerSize = Number(header.value);
  if (headerSize < header.next || headerSize > payload.length) throw damaged();

  const values: SqlValue[] = [];
  let at = header.next;
  let data = headerSize;
  while (at < headerSize) {
    const serial = readVarint(payload, at, headerSize);
    at = serial.next;
    const type = Number(serial.value);
    const size = type >= 12 ? (type - 12 - (type % 2)) / 2 : type < 0 ? -1 : FIXED_SIZES[type];
    if (size < 0 || data + size > payload.length) throw damaged();
    values.push(readValue(db, payload, view, type, data, size));
    data += size;
  }
  return values;
}

/** Of the serial types below 12. 10 and 11 are for SQLite's own use and never in a file. */
const FIXED_SIZES = [0, 1, 2, 3, 4, 6, 8, 8, 0, 0, -1, -1];

function readValue(
  db: SqliteDatabase,
  payload: Uint8Array,
  view: DataView,
  type: number,
  at: number,
  size: number,
): SqlValue {
  switch (type) {
    case 0:
      return null;
    case 1:
      return view.getInt8(at);
    case 2:
      return view.getInt16(at);
    case 3:
      return view.getInt8(at) * 65536 + view.getUint16(at + 1);
    case 4:
      return view.getInt32(at);
    case 5:
      return view.getInt16(at) * 4294967296 + view.getUint32(at + 2);
    case 6: {
      const high = view.getInt32(at);
      const low = view.getUint32(at + 4);
      const value = high * 4294967296 + low;
      return Number.isSafeInteger(value) ? value : BigInt(high) * BigInt(4294967296) + BigInt(low);
    }
    case 7: {
      const value = view.getFloat64(at);
      return Number.isNaN(value) ? null : value;
    }
    case 8:
      return 0;
    case 9:
      return 1;
    default: {
      const bytes = payload.subarray(at, at + size);
      return type % 2 === 0 ? bytes : db.decodeText(bytes);
    }
  }
}

// --- CREATE TABLE ----------------------------------------------------------------------

type ColumnDefinition = { name: string; fallback: SqlValue };
/** `rowidColumn` is the INTEGER PRIMARY KEY, which the record leaves out. -1 if there is none. */
type TableDefinition = { columns: ColumnDefinition[]; rowidColumn: number };

/** `quoted` is a name or a string, without its quotes. */
type Token = { text: string; quoted: '' | 'name' | 'string' };

const isWord = (token: Token | undefined, word: string): boolean =>
  token !== undefined && token.quoted === '' && token.text.toUpperCase() === word;

/** What ends the type of a column, and what starts a constraint of the table. */
const COLUMN_CONSTRAINTS = [
  'CONSTRAINT',
  'PRIMARY',
  'NOT',
  'NULL',
  'UNIQUE',
  'CHECK',
  'DEFAULT',
  'COLLATE',
  'REFERENCES',
  'GENERATED',
  'AS',
  'ON',
  'DEFERRABLE',
  'INITIALLY',
];
const TABLE_CONSTRAINTS = ['CONSTRAINT', 'PRIMARY', 'UNIQUE', 'CHECK', 'FOREIGN'];

function parseCreateTable(sql: string): TableDefinition {
  const tokens = tokenize(sql);
  const open = tokens.findIndex((token) => token.quoted === '' && token.text === '(');
  if (open < 0) throw new SqliteError('malformed database schema');

  // The parts between the outermost parentheses, by their commas.
  const parts: Token[][] = [[]];
  let depth = 1;
  let at = open + 1;
  for (; at < tokens.length; at += 1) {
    const token = tokens[at];
    if (token.quoted === '') {
      if (token.text === '(') depth += 1;
      if (token.text === ')') depth -= 1;
      if (depth === 0) break;
      if (token.text === ',' && depth === 1) {
        parts.push([]);
        continue;
      }
    }
    parts[parts.length - 1].push(token);
  }
  if (depth !== 0) throw new SqliteError('malformed database schema');
  if (tokens.slice(at).some((token) => isWord(token, 'WITHOUT'))) {
    throw new SqliteError('a table without rowid is not supported');
  }

  const columns: ColumnDefinition[] = [];
  const integers: boolean[] = [];
  let rowidColumn = -1;
  for (const part of parts) {
    if (part.length === 0) throw new SqliteError('malformed database schema');
    if (TABLE_CONSTRAINTS.some((word) => isWord(part[0], word))) {
      const key = part.findIndex((token) => isWord(token, 'PRIMARY'));
      // PRIMARY KEY (a), and no second column.
      if (key >= 0 && part[key + 3] && !part.slice(key + 3).some((token) => token.text === ',')) {
        const name = part[key + 3].text.toLowerCase();
        const index = columns.findIndex((column) => column.name.toLowerCase() === name);
        if (integers[index]) rowidColumn = index;
      }
      continue;
    }

    let typeEnd = 1;
    while (
      typeEnd < part.length &&
      !COLUMN_CONSTRAINTS.some((word) => isWord(part[typeEnd], word))
    ) {
      typeEnd += 1;
    }
    const type = part
      .slice(1, typeEnd)
      .map((token) => token.text)
      .join(' ')
      .toUpperCase();
    const constraints = part.slice(typeEnd);
    if (constraints.some((token) => isWord(token, 'GENERATED') || isWord(token, 'AS'))) {
      throw new SqliteError('a generated column is not supported');
    }
    const key = constraints.findIndex((token) => isWord(token, 'PRIMARY'));
    // Exactly INTEGER: an INT PRIMARY KEY is a column like any other.
    if (key >= 0 && type === 'INTEGER' && !isWord(constraints[key + 2], 'DESC')) {
      rowidColumn = columns.length;
    }
    integers.push(type === 'INTEGER');
    columns.push({ name: part[0].text, fallback: defaultOf(constraints, type) });
  }
  return { columns, rowidColumn };
}

function tokenize(sql: string): Token[] {
  const tokens: Token[] = [];
  const space = /\s/;
  const word = /[\w$.\u0080-\uffff]/;
  let at = 0;
  while (at < sql.length) {
    const char = sql[at];
    if (space.test(char)) {
      at += 1;
    } else if (sql.startsWith('--', at)) {
      const end = sql.indexOf('\n', at);
      at = end < 0 ? sql.length : end + 1;
    } else if (sql.startsWith('/*', at)) {
      const end = sql.indexOf('*/', at + 2);
      at = end < 0 ? sql.length : end + 2;
    } else if (char === '[') {
      const end = sql.indexOf(']', at);
      if (end < 0) throw new SqliteError('malformed database schema');
      tokens.push({ text: sql.slice(at + 1, end), quoted: 'name' });
      at = end + 1;
    } else if (char === '"' || char === '`' || char === "'") {
      // The quote itself is in it twice.
      let text = '';
      let from = at + 1;
      for (;;) {
        const end = sql.indexOf(char, from);
        if (end < 0) throw new SqliteError('malformed database schema');
        text += sql.slice(from, end);
        from = end + 1;
        if (sql[from] !== char) break;
        text += char;
        from += 1;
      }
      tokens.push({ text, quoted: char === "'" ? 'string' : 'name' });
      at = from;
    } else {
      let end = at + 1;
      if (word.test(char)) while (end < sql.length && word.test(sql[end])) end += 1;
      tokens.push({ text: sql.slice(at, end), quoted: '' });
      at = end;
    }
  }
  return tokens;
}

/** The DEFAULT of a column: a constant, which is all ALTER TABLE ADD COLUMN takes. */
function defaultOf(constraints: Token[], type: string): SqlValue {
  const at = constraints.findIndex((token) => isWord(token, 'DEFAULT'));
  if (at < 0) return null;
  const rest = constraints.slice(at + 1).filter((token) => token.quoted || token.text !== '(');
  let sign = 1;
  while (rest.length > 0 && rest[0].quoted === '' && /^[+-]$/.test(rest[0].text)) {
    if (rest[0].text === '-') sign = -sign;
    rest.shift();
  }
  const token = rest[0];
  if (!token) return null;
  if (token.quoted) return withAffinity(token.text, type);
  const text = token.text.toUpperCase();
  if (text === 'TRUE') return withAffinity(1, type);
  if (text === 'FALSE') return withAffinity(0, type);
  // 1e+5 comes as three tokens. Nobody writes one.
  return /^(\d|\.\d)/.test(text) ? withAffinity(sign * Number(text), type) : null;
}

/** The column's type has a say in how a value is kept. */
function withAffinity(value: number | string, type: string): SqlValue {
  if (type.includes('INT')) return toNumeric(value);
  if (/CHAR|CLOB|TEXT/.test(type)) return String(value);
  if (type === '' || type.includes('BLOB')) return value;
  return toNumeric(value);
}

function toNumeric(value: number | string): number | string {
  if (typeof value === 'number') return value;
  return /^\s*[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?\s*$/i.test(value) ? Number(value) : value;
}

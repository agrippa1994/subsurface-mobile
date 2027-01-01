// AI-generated (Claude)
// An event driven XML reader, and what turns the bytes of a file into its text. It stands
// in for libxml2's xmlReadMemory() as core/parse-xml.cpp calls it: no validation, no
// recovery. A document that is not well formed gives an error, and what was read of it up
// to there counts for nothing.
//
// It is more forgiving than libxml2 in one way, for the sake of speed: control characters,
// "]]>" in text and an attribute that is given twice pass.
//
// A logbook has millions of attributes, so the reader jumps from mark to mark with indexOf
// and takes slices. It looks at single characters only within a tag.

import { runSteps, type Steps } from '../steps';

export { decodeXml } from './decode';

export type XmlHandler = {
  /**
   * A start tag, or an empty element, which `close` follows at once. Names are as written,
   * with their prefix. `attributes` is name, value, name, value, and has the xmlns
   * declarations too. The array belongs to whoever gets it.
   */
  open(name: string, attributes: string[]): void;
  /**
   * The whole text between two tags, comments or processing instructions, in one piece.
   * A CDATA section is a text of its own. White space alone comes too.
   */
  text(value: string, isCdata: boolean): void;
  close(name: string): void;
};

/** The name of the root element if there is one, and why the document is not well formed. */
export type XmlResult = { root: string | null; errors: string[] };

/** How much is read between two yields. */
const STEP_LENGTH = 64 * 1024;

/** Entities can hold entities. What they make of a document ends here. */
const MAX_ENTITY_DEPTH = 20;
const MAX_ENTITY_LENGTH = 10_000_000;

const NAMED_ENTITIES: Record<string, string> = {
  lt: '<',
  gt: '>',
  amp: '&',
  quot: '"',
  apos: "'",
};

class XmlError extends Error {}

const TAB = 9;
const LINE_FEED = 10;
const SPACE = 32;
const EXCLAMATION = 33;
const DOUBLE_QUOTE = 34;
const SINGLE_QUOTE = 39;
const SLASH = 47;
const EQUALS = 61;
const GREATER = 62;
const QUESTION = 63;

/** Whether a name can start with it. Everything above ASCII passes. */
function isNameStart(code: number): boolean {
  return (
    (code >= 97 && code <= 122) ||
    (code >= 65 && code <= 90) ||
    code === 95 ||
    code === 58 ||
    code > 127
  );
}

function isNameChar(code: number): boolean {
  return isNameStart(code) || (code >= 48 && code <= 57) || code === 45 || code === 46;
}

function isSpace(code: number): boolean {
  return code === SPACE || code === LINE_FEED || code === TAB;
}

/** Whether `text` has nothing but white space, which libxml2 calls a blank node. */
export function isBlank(text: string): boolean {
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (!isSpace(code) && code !== 13) return false;
  }
  return true;
}

/** The position after the name that starts at `from`, or `from` if there is none. */
function skipName(text: string, from: number): number {
  if (!isNameStart(text.charCodeAt(from))) return from;
  let at = from + 1;
  while (isNameChar(text.charCodeAt(at))) at++;
  return at;
}

function skipSpace(text: string, from: number): number {
  let at = from;
  while (isSpace(text.charCodeAt(at))) at++;
  return at;
}

/** The next place of a character, remembered until the reading has gone past it. */
class NextPlace {
  private at = -1;

  constructor(
    private readonly text: string,
    private readonly wanted: string,
  ) {}

  /** Whether there is one in `from` up to `to`. Calls have to go forward. */
  isWithin(from: number, to: number): boolean {
    if (this.at < from) {
      const found = this.text.indexOf(this.wanted, from);
      this.at = found < 0 ? Infinity : found;
    }
    return this.at < to;
  }
}

/** Puts in what the entities in `text` stand for. */
function expandEntities(
  text: string,
  entities: Map<string, string> | null,
  depth: number = 0,
): string {
  let out = '';
  let from = 0;
  for (;;) {
    const at = text.indexOf('&', from);
    if (at < 0) return out + text.slice(from);
    out += text.slice(from, at);
    const end = text.indexOf(';', at);
    if (end < 0) throw new XmlError("'&' without an entity");
    const name = text.slice(at + 1, end);
    from = end + 1;
    if (name.charCodeAt(0) === 35) {
      out += characterOf(name);
      continue;
    }
    if (skipName(name, 0) !== name.length || name === '') {
      throw new XmlError("'&' without an entity");
    }
    if (Object.hasOwn(NAMED_ENTITIES, name)) {
      out += NAMED_ENTITIES[name];
      continue;
    }
    const value = entities?.get(name);
    if (value === undefined) throw new XmlError(`Entity '${name}' not defined`);
    if (depth >= MAX_ENTITY_DEPTH) throw new XmlError(`Entity '${name}' refers to itself`);
    out += expandEntities(value, entities, depth + 1);
    if (out.length > MAX_ENTITY_LENGTH) throw new XmlError('Entities stand for too much text');
  }
}

/** What a reference such as `#228` or `#xe4` stands for. */
function characterOf(name: string): string {
  const isHex = name.charCodeAt(1) === 120;
  const digits = name.slice(isHex ? 2 : 1);
  const code = (isHex ? /^[0-9a-f]+$/i : /^[0-9]+$/).test(digits)
    ? parseInt(digits, isHex ? 16 : 10)
    : NaN;
  const isCharacter =
    code === TAB ||
    code === LINE_FEED ||
    code === 13 ||
    (code >= 0x20 && code <= 0xd7ff) ||
    (code >= 0xe000 && code <= 0xfffd) ||
    (code >= 0x10000 && code <= 0x10ffff);
  if (!isCharacter) throw new XmlError(`'&${name};' is not a character`);
  return String.fromCodePoint(code);
}

/** The entities an internal subset declares. Everything else in it is skipped. */
function readSubset(subset: string, entities: Map<string, string>): void {
  const declaration = /<!--[\s\S]*?-->|<!ENTITY\s+([^\s%"']+)\s+(?:"([^"]*)"|'([^']*)')\s*>/g;
  for (const match of subset.matchAll(declaration)) {
    if (match[1] !== undefined && !entities.has(match[1])) {
      entities.set(match[1], match[2] ?? match[3]);
    }
  }
}

/** The position after the document type declaration that starts at `from`. */
function skipDoctype(text: string, from: number, entities: Map<string, string>): number {
  let at = from;
  while (at < text.length) {
    const char = text[at];
    if (char === '>') return at + 1;
    if (char === '"' || char === "'") {
      at = text.indexOf(char, at + 1);
      if (at < 0) break;
      at++;
    } else if (char === '[') {
      const start = at + 1;
      at = endOfSubset(text, start);
      if (at < 0) break;
      readSubset(text.slice(start, at), entities);
      at++;
    } else {
      at++;
    }
  }
  throw new XmlError('The document type declaration does not end');
}

/** The position of the bracket that ends the internal subset, or -1. */
function endOfSubset(text: string, from: number): number {
  let at = from;
  while (at >= 0 && at < text.length) {
    const char = text[at];
    if (char === ']') return at;
    if (char === '"' || char === "'") {
      at = text.indexOf(char, at + 1);
      if (at < 0) return -1;
      at++;
    } else if (text.startsWith('<!--', at)) {
      at = text.indexOf('-->', at + 4);
      if (at < 0) return -1;
      at += 3;
    } else {
      at++;
    }
  }
  return -1;
}

/**
 * Reads `source` and tells `handler` what it has, yielding about every 64 KB. With an entry
 * in `errors` the document is not well formed and the reading ended there: whoever took
 * the events has to drop what it made of them.
 */
export function* parseXml(source: string, handler: XmlHandler): Steps<XmlResult> {
  const result: XmlResult = { root: null, errors: [] };
  const text = source.includes('\r') ? source.replace(/\r\n?/g, '\n') : source;
  let at = text.charCodeAt(0) === 0xfeff ? 1 : 0;
  try {
    yield* read();
  } catch (error) {
    if (!(error instanceof XmlError)) throw error;
    const line = text.slice(0, at).split('\n').length;
    result.errors.push(`line ${line}: ${error.message}`);
  }
  return result;

  function* read(): Steps<void> {
    const length = text.length;
    const entities = new Map<string, string>();
    const names: string[] = [];
    // The names the last tag had at each place. Samples are all alike, and comparing with
    // what is known makes no new string.
    const knownAttributes: string[] = [];
    let knownElement = '';
    const nextAmpersand = new NextPlace(text, '&');
    const nextLineFeed = new NextPlace(text, '\n');
    const nextTab = new NextPlace(text, '\t');
    const nextLess = new NextPlace(text, '<');
    let pause = at + STEP_LENGTH;

    while (at < length) {
      if (at >= pause) {
        pause = at + STEP_LENGTH;
        yield;
      }

      // Text, up to the next mark.
      let less = text.indexOf('<', at);
      if (less < 0) less = length;
      if (less > at) {
        const value = text.slice(at, less);
        if (names.length === 0) {
          if (!isBlank(value)) {
            throw new XmlError(
              result.root === null
                ? "Start tag expected, '<' not found"
                : 'Extra content at the end of the document',
            );
          }
        } else {
          handler.text(
            nextAmpersand.isWithin(at, less) ? expandEntities(value, entities) : value,
            false,
          );
        }
        at = less;
        if (at === length) break;
      }

      const kind = text.charCodeAt(at + 1);
      if (kind === SLASH) {
        const name = names.pop();
        if (name === undefined) throw new XmlError('An end tag without its start tag');
        if (!text.startsWith(name, at + 2)) {
          throw new XmlError(`Opening and ending tag mismatch: ${name}`);
        }
        const end = skipSpace(text, at + 2 + name.length);
        if (text.charCodeAt(end) !== GREATER) {
          throw new XmlError(`Opening and ending tag mismatch: ${name}`);
        }
        handler.close(name);
        at = end + 1;
        continue;
      }

      if (kind === EXCLAMATION) {
        if (text.startsWith('<!--', at)) {
          const end = text.indexOf('-->', at + 4);
          if (end < 0) throw new XmlError('A comment does not end');
          at = end + 3;
        } else if (names.length > 0 && text.startsWith('<![CDATA[', at)) {
          const end = text.indexOf(']]>', at + 9);
          if (end < 0) throw new XmlError('A CDATA section does not end');
          if (end > at + 9) handler.text(text.slice(at + 9, end), true);
          at = end + 3;
        } else if (result.root === null && text.startsWith('<!DOCTYPE', at)) {
          at = skipDoctype(text, at + 9, entities);
        } else {
          throw new XmlError("Misplaced '<!'");
        }
        continue;
      }

      if (kind === QUESTION) {
        const end = text.indexOf('?>', at + 2);
        if (end < 0) throw new XmlError('A processing instruction does not end');
        at = end + 2;
        continue;
      }

      // A start tag.
      let pos = at + 1;
      let name: string;
      if (
        knownElement !== '' &&
        text.startsWith(knownElement, pos) &&
        !isNameChar(text.charCodeAt(pos + knownElement.length))
      ) {
        name = knownElement;
        pos += name.length;
      } else {
        const end = skipName(text, pos);
        if (end === pos) throw new XmlError('Invalid element name');
        name = text.slice(pos, end);
        knownElement = name;
        pos = end;
      }
      if (names.length === 0) {
        if (result.root !== null) throw new XmlError('Extra content at the end of the document');
        result.root = name;
      }

      const attributes: string[] = [];
      let isEmpty = false;
      for (;;) {
        const code = text.charCodeAt(pos);
        if (code === GREATER) {
          pos++;
          break;
        }
        if (code === SLASH && text.charCodeAt(pos + 1) === GREATER) {
          isEmpty = true;
          pos += 2;
          break;
        }
        if (!isSpace(code)) throw new XmlError(`The start tag of ${name} does not end`);
        pos = skipSpace(text, pos + 1);
        const first = text.charCodeAt(pos);
        if (first === GREATER || first === SLASH) continue;

        const known = knownAttributes[attributes.length >> 1];
        let attribute: string;
        if (
          known !== undefined &&
          text.startsWith(known, pos) &&
          text.charCodeAt(pos + known.length) === EQUALS
        ) {
          attribute = known;
          pos += known.length;
        } else {
          const end = skipName(text, pos);
          if (end === pos) throw new XmlError(`The start tag of ${name} does not end`);
          attribute = text.slice(pos, end);
          knownAttributes[attributes.length >> 1] = attribute;
          pos = skipSpace(text, end);
          if (text.charCodeAt(pos) !== EQUALS) {
            throw new XmlError(`Attribute ${attribute} without a value`);
          }
        }
        pos++;
        let quote = text.charCodeAt(pos);
        if (quote !== SINGLE_QUOTE && quote !== DOUBLE_QUOTE) {
          pos = skipSpace(text, pos);
          quote = text.charCodeAt(pos);
          if (quote !== SINGLE_QUOTE && quote !== DOUBLE_QUOTE) {
            throw new XmlError(`The value of ${attribute} has no quotes`);
          }
        }
        const start = pos + 1;
        const end = text.indexOf(quote === SINGLE_QUOTE ? "'" : '"', start);
        if (end < 0) throw new XmlError(`The value of ${attribute} does not end`);
        let value = text.slice(start, end);
        if (nextLess.isWithin(start, end)) {
          throw new XmlError(`'<' in the value of ${attribute}`);
        }
        if (nextLineFeed.isWithin(start, end) || nextTab.isWithin(start, end)) {
          value = value.replace(/[\n\t]/g, ' ');
        }
        if (nextAmpersand.isWithin(start, end)) value = expandEntities(value, entities);
        attributes.push(attribute, value);
        pos = end + 1;
      }
      at = pos;
      handler.open(name, attributes);
      if (isEmpty) handler.close(name);
      else names.push(name);
    }

    if (names.length > 0) {
      throw new XmlError(`Premature end of data in tag ${names[names.length - 1]}`);
    }
    if (result.root === null) throw new XmlError('Document is empty');
  }
}

/** The root element's name and attributes, without reading on. Null if there is none. */
export function readRoot(text: string): { name: string; attributes: string[] } | null {
  let root: { name: string; attributes: string[] } | null = null;
  const found = new Error('found');
  const handler: XmlHandler = {
    open(name, attributes) {
      root = { name, attributes };
      throw found;
    },
    text() {},
    close() {},
  };
  try {
    runSteps(parseXml(text, handler));
  } catch (error) {
    if (error !== found) throw error;
  }
  return root;
}

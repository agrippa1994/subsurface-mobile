// AI-generated (Claude)
// The XML reader, its decoder and the tree, in place of libxml2.

import { describe, expect, it } from 'vitest';

import {
  attributeOf,
  parseDocument,
  readDocument,
  rootElement,
  serializeXml,
  stripBlankText,
  stripNamespaces,
  textContent,
  walkDocument,
} from '../../modules/ssrf-core/src/core/xml/dom';
import { decodeXml, parseXml, readRoot } from '../../modules/ssrf-core/src/core/xml/reader';
import { runSteps } from '../../modules/ssrf-core/src/core/steps';

type Event = ['open', string, ...string[]] | ['text' | 'cdata' | 'close', string];

function read(text: string): { events: Event[]; root: string | null; errors: string[] } {
  const events: Event[] = [];
  const result = runSteps(
    parseXml(text, {
      open: (name, attributes) => events.push(['open', name, ...attributes]),
      text: (value, isCdata) => events.push([isCdata ? 'cdata' : 'text', value]),
      close: (name) => events.push(['close', name]),
    }),
  );
  return { events, ...result };
}

const errorOf = (text: string) => read(text).errors[0];

describe('parseXml', () => {
  it('tells what a document has, in order', () => {
    const text = `\ufeff<?xml version='1.0'?>
<!DOCTYPE a [<!ENTITY x "<b>"> <!ELEMENT a ANY>]>
<!-- a -- comment > --><a:b  one='1' two = "2"><c/>text<?pi >?><d >more</d ></a:b>
<!-- end -->`;
    expect(read(text)).toEqual({
      root: 'a:b',
      errors: [],
      events: [
        ['open', 'a:b', 'one', '1', 'two', '2'],
        ['open', 'c'],
        ['close', 'c'],
        ['text', 'text'],
        ['open', 'd'],
        ['text', 'more'],
        ['close', 'd'],
        ['close', 'a:b'],
      ],
    });
  });

  it('puts in characters for entities', () => {
    const text = `<!DOCTYPE a [<!ENTITY me "M&#38;M">]><a b="&lt;&#10;&me;">&amp;&#xe4;&#128512;&apos;</a>`;
    expect(read(text).events).toEqual([
      ['open', 'a', 'b', '<\nM&M'],
      ['text', "&ä😀'"],
      ['close', 'a'],
    ]);
  });

  it('makes one line end of every kind, and a space of each in an attribute', () => {
    expect(read('<a b="1\r\n2\t3\n4">x\r\ny\rz\n</a>').events).toEqual([
      ['open', 'a', 'b', '1 2 3 4'],
      ['text', 'x\ny\nz\n'],
      ['close', 'a'],
    ]);
  });

  it('leaves CDATA alone and apart from the text beside it', () => {
    expect(read('<a>x<![CDATA[<b>&amp;]]]>y</a>').events).toEqual([
      ['open', 'a'],
      ['text', 'x'],
      ['cdata', '<b>&amp;]'],
      ['text', 'y'],
      ['close', 'a'],
    ]);
  });

  it('knows names from one another that start alike', () => {
    const text = '<r><dive number="1"/><divecomputer numbers="2"/><dive num="3"/></r>';
    expect(read(text).events.filter(([kind]) => kind === 'open')).toEqual([
      ['open', 'r'],
      ['open', 'dive', 'number', '1'],
      ['open', 'divecomputer', 'numbers', '2'],
      ['open', 'dive', 'num', '3'],
    ]);
  });

  it.each([
    ['', 'Document is empty'],
    ['  \n', 'Document is empty'],
    ['not a logbook', "Start tag expected, '<' not found"],
    ['<a>', 'Premature end of data in tag a'],
    ['<a><b></a></b>', 'Opening and ending tag mismatch: b'],
    ['<a></ab>', 'Opening and ending tag mismatch: a'],
    ['<a/><b/>', 'Extra content at the end of the document'],
    ['<a/>text', 'Extra content at the end of the document'],
    ['<a b="1" c="2', 'The value of c does not end'],
    ['<a b="1', 'The value of b does not end'],
    ['<a b=1/>', 'The value of b has no quotes'],
    ['<a b/>', 'Attribute b without a value'],
    ['<a b="1"c="2"/>', 'The start tag of a does not end'],
    ['<a b="<"/>', "'<' in the value of b"],
    ['<a', 'The start tag of a does not end'],
    ['<a>a & b</a>', "'&' without an entity"],
    ['<a>&nbsp;</a>', "Entity 'nbsp' not defined"],
    ['<a>&#0;</a>', "'&#0;' is not a character"],
    ['<a>&#x1;</a>', "'&#x1;' is not a character"],
    ['<a><!-- ', 'A comment does not end'],
    ['<a><![CDATA[ ', 'A CDATA section does not end'],
    ['<!DOCTYPE a [', 'The document type declaration does not end'],
    ['<a>< b/></a>', 'Invalid element name'],
  ])('refuses %j', (text, message) => {
    expect(errorOf(text)).toBe(`line ${text.split('\n').length}: ${message}`);
  });

  it('ends entities that refer to one another', () => {
    const loop = '<!DOCTYPE a [<!ENTITY x "&y;"><!ENTITY y "&x;">]><a>&x;</a>';
    expect(errorOf(loop)).toContain('refers to itself');
    const names = 'abcdefghij'.split('');
    const entities = names.map(
      (name, i) => `<!ENTITY ${name} "${i === 0 ? 'lollollol' : `&${names[i - 1]};`.repeat(10)}">`,
    );
    expect(errorOf(`<!DOCTYPE a [${entities.join('')}]><a>&j;</a>`)).toContain('too much');
  });

  it('says on which line the trouble is', () => {
    expect(errorOf('<a>\r\n<b>\r\n</a>')).toMatch(/^line 3:/);
  });

  it('gives way every 64 KB', () => {
    const text = `<a>${'<b c="d"/>\n'.repeat(30_000)}</a>`;
    const steps = parseXml(text, { open() {}, text() {}, close() {} });
    let count = 0;
    while (!steps.next().done) count++;
    expect(count).toBe(Math.floor(text.length / (64 * 1024)));
  });

  it('readRoot() does not need the rest', () => {
    expect(readRoot('<?xml version="1.0"?><dives a="b"><broken')).toEqual({
      name: 'dives',
      attributes: ['a', 'b'],
    });
    expect(readRoot('nothing')).toBeNull();
  });
});

describe('decodeXml', () => {
  const latin1 = (text: string) => Uint8Array.from(text, (char) => char.charCodeAt(0));
  const utf16 = (text: string, isBigEndian: boolean) =>
    Uint8Array.from(
      Array.from(text).flatMap((char) => {
        const code = char.charCodeAt(0);
        return isBigEndian ? [code >> 8, code & 255] : [code & 255, code >> 8];
      }),
    );

  it('reads UTF-8, with a mark or without', () => {
    const bytes = new TextEncoder().encode('<a>Höhle 😀 \ufffd</a>');
    expect(decodeXml(bytes)).toBe('<a>Höhle 😀 \ufffd</a>');
    expect(decodeXml(Uint8Array.from([0xef, 0xbb, 0xbf, ...bytes]))).toBe('<a>Höhle 😀 \ufffd</a>');
  });

  it('reads UTF-16 of either kind', () => {
    for (const text of ['\ufeff<a>Höhle €</a>', '<a>Höhle €</a>']) {
      expect(decodeXml(utf16(text, false))).toBe('<a>Höhle €</a>');
      expect(decodeXml(utf16(text, true))).toBe('<a>Höhle €</a>');
    }
  });

  it('goes by what the declaration says', () => {
    const declared = (encoding: string) => `<?xml version="1.0" encoding='${encoding}'?><a>`;
    expect(decodeXml(latin1(`${declared('ISO-8859-1')}\xe4\x80`))).toMatch(/ä\x80$/);
    expect(decodeXml(latin1(`${declared('Windows-1252')}\xe4\x80`))).toMatch(/ä€$/);
    expect(decodeXml(latin1(`${declared('windows-1251')}\xe4`))).toMatch(/д$/);
    expect(decodeXml(latin1(`${declared('ISO-8859-15')}\xa4`))).toMatch(/€$/);
    expect(decodeXml(latin1(`${declared('something')}\xe4`))).toMatch(/ä$/);
  });

  it('takes what is not UTF-8 for ISO-8859-1, as parse_xml_buffer() does', () => {
    expect(decodeXml(latin1('<a>H\xf6hle</a>'))).toBe('<a>Höhle</a>');
    expect(decodeXml(latin1(`<?xml version="1.0" encoding="utf-8"?>\xf6`))).toMatch(/ö$/);
    expect(decodeXml(Uint8Array.of(0xed, 0xa0, 0x80))).toBe('\xed\xa0\x80');
  });

  it('ends at a zero byte', () => {
    expect(decodeXml(latin1('<a/>\0\0\0'))).toBe('<a/>');
    expect(decodeXml(new Uint8Array())).toBe('');
  });

  it('reads more than a call can take as arguments', () => {
    const bytes = new Uint8Array(300_000).fill(0xe4);
    expect(decodeXml(bytes)).toBe('ä'.repeat(300_000));
  });
});

describe('the tree', () => {
  const text = `<p:a xmlns:p="urn:p" xmlns="urn:d" p:x="1" y="2">
  <b/>one<![CDATA[two]]><c xmlns="">three<d/></c><q:e/></p:a>`;

  it('knows namespaces, and goes back to the outer ones', () => {
    const root = rootElement(readDocument(text)!)!;
    expect([root.name, root.prefix, root.uri]).toEqual(['a', 'p', 'urn:p']);
    expect(root.namespaces).toEqual([
      { prefix: 'p', uri: 'urn:p' },
      { prefix: '', uri: 'urn:d' },
    ]);
    expect(root.attributes.map(({ name, uri }) => [name, uri])).toEqual([
      ['x', 'urn:p'],
      ['y', ''],
    ]);
    expect(attributeOf(root, 'y')).toBe('2');
    expect(attributeOf(root, 'x')).toBeUndefined();
    const elements = root.children.filter((child) => child.type === 'element');
    expect(elements.map(({ name, uri }) => [name, uri])).toEqual([
      ['b', 'urn:d'],
      ['c', ''],
      ['q:e', 'urn:d'],
    ]);
    expect(textContent(root)).toBe('\n  onetwothree');
  });

  it('can be told as the text it came from, and written', () => {
    const document = readDocument(text)!;
    const events: Event[] = [];
    walkDocument(document, {
      open: (name, attributes) => events.push(['open', name, ...attributes]),
      text: (value, isCdata) => events.push([isCdata ? 'cdata' : 'text', value]),
      close: (name) => events.push(['close', name]),
    });
    expect(events).toEqual(read(text).events);
    const written = serializeXml(document);
    expect(serializeXml(readDocument(written)!)).toBe(written);
    expect(serializeXml(readDocument('<a b="&#10;&quot;&lt;">&lt;&amp;\n</a>')!)).toBe(
      '<a b="&#10;&quot;&lt;">&lt;&amp;\n</a>',
    );
  });

  it('can lose its namespaces and its white space', () => {
    const document = readDocument('<a xmlns="urn:x" xmlns:k="urn:y"> <b> <k:c/>\n</b> t </a>')!;
    stripNamespaces(document, (uri) => uri === 'urn:x');
    stripBlankText(document);
    const root = rootElement(document)!;
    expect(root.uri).toBe('');
    expect(root.namespaces).toEqual([{ prefix: 'k', uri: 'urn:y' }]);
    expect(serializeXml(document)).toBe('<a xmlns:k="urn:y"><b><k:c/></b> t </a>');
    expect(root.children.map(({ index }) => index)).toEqual([0, 1]);
  });

  it('is not there for a broken document', () => {
    expect(readDocument('<a><b></a>')).toBeNull();
    expect(runSteps(parseDocument('<a><b></a>')).errors).toHaveLength(1);
  });

  it('does not mind how deep a document is', () => {
    const depth = 50_000;
    const document = readDocument('<a>'.repeat(depth) + 'x' + '</a>'.repeat(depth))!;
    expect(textContent(document)).toBe('x');
    expect(serializeXml(document)).toHaveLength(7 * depth + 1);
  });
});

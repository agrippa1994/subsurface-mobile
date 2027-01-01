// AI-generated (Claude)
// XPath and XSLT, in place of libxslt. With XSLT_REFERENCE=1 what is expected is also compared
// with what xsltproc gives, which macOS has.

import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { readDocument, serializeXml } from '../../modules/ssrf-core/src/core/xml/dom';
import {
  formatNumber,
  numberToString,
  parseNumber,
  parsePicture,
} from '../../modules/ssrf-core/src/core/xml/numbers';
import { applyStylesheet, compileStylesheet } from '../../modules/ssrf-core/src/core/xml/xslt';
import { runSteps } from '../../modules/ssrf-core/src/core/steps';
import { tempDir } from '../harness/fixtures';

const isReference = process.env.XSLT_REFERENCE === '1';

const START =
  '<xsl:stylesheet version="1.0" xmlns:xsl="http://www.w3.org/1999/XSL/Transform" xmlns:xt="http://www.jclark.com/xt" xmlns:n="urn:n">';

function run(
  content: string,
  input: string,
  params: Record<string, string> = {},
  more: Record<string, string> = {},
): string {
  const files: Record<string, string> = {
    main: `${START}${content}</xsl:stylesheet>`,
    ...more,
  };
  const sheet = compileStylesheet('main', (name) => files[name]);
  const result = runSteps(applyStylesheet(sheet, readDocument(input)!, params));
  const shown = typeof result === 'string' ? result : serializeXml(result);
  if (isReference) expect(shown).toBe(reference(files, input, params));
  return shown;
}

function reference(
  files: Record<string, string>,
  input: string,
  params: Record<string, string>,
): string {
  const dir = tempDir();
  for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text);
  writeFileSync(join(dir, 'input'), input);
  const options = Object.entries(params).flatMap(([name, value]) => ['--param', name, value]);
  const paths = [join(dir, 'main'), join(dir, 'input')];
  const output = execFileSync('xsltproc', [...options, ...paths], {
    encoding: 'utf8',
  });
  if (!output.startsWith('<?xml')) return output;
  // The result may be only a part of a document.
  const inner = output.replace(/^<\?xml.*\?>\n/, '').replace(/\n$/, '');
  const document = readDocument(`<all>${inner}</all>`)!;
  return serializeXml(document).replace(/^<all>|<\/all>$| xmlns(:\w+)?="[^"]*"/g, '');
}

const INPUT = `<log><dive n="1"><depth>12.5</depth><depth>7</depth><gas>air</gas></dive><dive n="2"><depth/>\
<gas n:x="y" xmlns:n="urn:n">nx😀z</gas></dive><n:dive xmlns:n="urn:n" n="3"/><dive n="4"><gas>air</gas></dive></log>`;

/** The text of an expression, from the second child of `log`. */
function xpath(expression: string): string {
  const select = expression.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  return run(
    `<xsl:output method="text"/><xsl:key name="gases" match="dive" use="gas"/>
     <xsl:template match="/"><xsl:variable name="v" select="/log/dive"/>
     <xsl:variable name="f">12</xsl:variable><xsl:variable name="e"><xsl:if test="false()"/></xsl:variable>
     <xsl:for-each select="/log/*[2]"><xsl:value-of select="${select}"/></xsl:for-each></xsl:template>`,
    INPUT,
  );
}

describe('XPath', () => {
  it.each([
    // Paths.
    ['@n', '2'],
    ['count(//dive)', '3'],
    ['count(//*)', '11'],
    ['count(/log/dive/@*)', '3'],
    ['count(*)', '2'],
    ['count(//node())', '16'],
    ['//n:dive/@n', '3'],
    ['name(//n:dive)', 'n:dive'],
    ['local-name(//n:dive)', 'dive'],
    ['name(gas/@n:x)', 'n:x'],
    ['count(../*)', '4'],
    ['count(ancestor::*)', '1'],
    ['count(ancestor-or-self::*)', '2'],
    ['count(ancestor::node())', '2'],
    ['preceding-sibling::dive/@n', '1'],
    ['following-sibling::dive/@n', '4'],
    ['following-sibling::*[1]/@n', '3'],
    ['/log/*[last()]/preceding-sibling::*[1]/@n', '3'],
    ['/log/*[last()]/preceding-sibling::*/@n', '1'],
    ['/log/*[last()]/preceding-sibling::dive[gas][1]/@n', '2'],
    ['/log/*[last()]/preceding-sibling::dive[gas][position() = 2]/@n', '1'],
    ['(//dive | //gas)[last()]', 'air'],
    ['(//dive[3] | //dive[1])[1]/@n', '1'],
    ['$v[2]/@n', '2'],
    ['$v[@n &gt; 1][2]/@n'.replace('&gt;', '>'), '4'],
    ['//dive[gas = "air"][2]/@n', '4'],
    ['//depth[1]', '12.5'],
    ['count(//depth[1])', '2'],
    ['count(//dive[@n = current()/@n])', '1'],
    ['$v/self::dive[@n=4]/gas', 'air'],
    ['count(descendant::text())', '1'],
    ['count(key("gases", "air"))', '2'],
    ['key("gases", "air")[2]/@n', '4'],
    ['generate-id(//dive[1]) = generate-id($v[1])', 'true'],
    ['count(xt:node-set($f)/node())', '1'],
    ['xt:node-set($f)/text() + 1', '13'],
    // Conversions and comparisons.
    ['1 = "1.0"', 'true'],
    ['"1" = "1.0"', 'false'],
    ['//depth = 7', 'true'],
    ['//depth != 7', 'true'],
    ['//depth > 12', 'true'],
    ['12 < //depth', 'true'],
    ['//depth = ""', 'true'],
    ['//nothing = ""', 'false'],
    ['//nothing != ""', 'false'],
    ['not(//nothing)', 'true'],
    ['//gas = //dive/gas', 'true'],
    ['$f = 12 and $f = "12"', 'true'],
    ['boolean($e)', 'true'],
    ['$e = ""', 'true'],
    ['boolean("")', 'false'],
    ['boolean(0 div 0)', 'false'],
    ['true() = 5', 'true'],
    ['number("")', 'NaN'],
    ['number(" 12 ")', '12'],
    ['number("-")', '0'],
    ['number(gas)', 'NaN'],
    ['sum(//dive/@n)', '7'],
    // Numbers.
    ['1 + 2 * 3 - 4 div 2', '5'],
    ['-7 mod 3', '-1'],
    ['7.5 mod 2', '1.5'],
    ['1 div 0', 'Infinity'],
    ['- - 3', '3'],
    ['round(-2.5)', '-2'],
    ['round(2.5)', '3'],
    ['floor(-0.5)', '-1'],
    ['0.1 + 0.2', '0.3'],
    ['1 div 3', '0.333333333333333'],
    ['1000000 * 1000000', '1e+12'],
    // Strings.
    ['concat("a", 1, true())', 'a1true'],
    ['substring("12345", 2)', '2345'],
    ['substring("12345", 1.5, 2.6)', '234'],
    ['substring("12345", 0, 3)', '12'],
    ['substring("12345", 0 div 0, 3)', ''],
    ['substring("12345", -42, 1 div 0)', '12345'],
    ['substring(gas, 3, 1)', '😀'],
    ['substring(gas, 4)', 'z'],
    ['string-length(gas)', '4'],
    ['substring-before("1999/04", "/")', '1999'],
    ['substring-before("1999", "/")', ''],
    ['substring-after("1999/04", "/")', '04'],
    ['substring-after("1999", "")', '1999'],
    ['translate("bar", "abc", "AB")', 'BAr'],
    ['translate("--aaa--", "abc-", "ABC")', 'AAA'],
    ['normalize-space("  a  b ")', 'a b'],
    ['contains("abc", "")', 'true'],
    ['starts-with("abc", "ab")', 'true'],
    ['format-number(7.005, "00")', '07'],
  ])('%s', (expression, expected) => {
    expect(xpath(expression)).toBe(expected);
  });

  it.each([
    ['following::a', 'the axis following is not supported'],
    ['document("x")', 'the function document() is not supported'],
    ['comment()', 'the function comment() is not supported'],
    ['concat("a")', 'concat() has other arguments'],
    ['a[', 'unexpected its end'],
    ['z:a', 'no namespace for z'],
    ['$missing', 'Variable $missing is not defined'],
    ['format-number(1, "#,##0")', "format-number() with '#,##0' is not supported"],
    ['"a"/b', 'A path starts at something without nodes'],
  ])('refuses %s', (expression, message) => {
    expect(() => xpath(expression)).toThrow(message);
  });
});

describe('numbers', () => {
  it.each([
    ['1.', 1],
    ['.', NaN],
    ['.5', 0.5],
    ['-.5', -0.5],
    ['+5', NaN],
    ['1e3', 1000],
    ['1E-3', 0.001],
    ['12,5', NaN],
    ['1 2', NaN],
    ['007', 7],
  ])('reads %j', (text, value) => expect(parseNumber(text)).toBe(value));

  it.each([
    [1e9 + 0.5, '1.0000000005e+09'],
    [2147483648, '2.147483648e+09'],
    [0.00001, '0.00001'],
    [0.000009999, '9.999e-06'],
    [314.5172119140625, '314.517211914062'],
    [-2.8336029052734375 / 3, '-0.944534301757812'],
  ])('writes %d', (value, text) => {
    expect(numberToString(value)).toBe(text);
  });

  it.each([
    [0.25, '#.#', '0.2'],
    [0.15, '#.#', '0.2'],
    [0.125, '#.##', '0.13'],
    [0.995, '#.##', '0.99'],
    [3849.25, '#.#', '3849.2'],
    [2.5, '#', '3'],
    [-0.004, '#.##', '-0'],
    [-0.004, '0.00', '-0.00'],
    [0, '#.##', '0'],
    [12, '#.##', '12'],
    [12.5, '0.00', '12.50'],
    [0.5, '#.##', '0.5'],
    [7, '00', '07'],
    [NaN, '00', 'NaN'],
  ])('formats %d as %s', (value, picture, text) => {
    expect(formatNumber(value, parsePicture(picture)!)).toBe(text);
  });
});

describe('XSLT', () => {
  const template = (body: string) => `<xsl:template match="/">${body}</xsl:template>`;

  it('makes elements and attributes', () => {
    const body = `<a b="{/r/@x}-{{1}}{'}'}"><xsl:attribute name="c{1}"><xsl:text>t</xsl:text>
      <xsl:value-of select="/r/@x"/></xsl:attribute><xsl:attribute name="b">new</xsl:attribute>
      <d/>x</a>`;
    expect(run(template(body), '<r x="7"/>')).toBe('<a b="new" c1="t7"><d/>x</a>');
    expect(run(template(`<a b="{/r/@x}-{{1}}{'}'}"/>`), '<r x="7"/>')).toBe('<a b="7-{1}}"/>');
  });

  // A mistake in a stylesheet for which libxslt gives up the whole document.
  it.skipIf(isReference)('leaves out an attribute that comes too late', () => {
    const body = '<a>x<xsl:attribute name="late">no</xsl:attribute></a>';
    expect(run(template(body), '<r/>')).toBe('<a>x</a>');
  });

  it('chooses the template by priority, then the last one', () => {
    const rules = `<xsl:template match="*"><any><xsl:apply-templates/></any></xsl:template>
      <xsl:template match="a"><a1/></xsl:template>
      <xsl:template match="a"><a2/></xsl:template>
      <xsl:template match="r/b"><rb/></xsl:template>
      <xsl:template match="b|n:c"><bc/></xsl:template>`;
    const input = '<r xmlns:n="urn:n"><a/><b/><n:c/><c>t<b/></c></r>';
    expect(run(rules, input)).toBe('<any><a2/><rb/><bc/><any>t<bc/></any></any>');
  });

  it('goes on to the children where there is no template', () => {
    const rule = '<xsl:strip-space elements="*"/><xsl:template match="b"><b/></xsl:template>';
    expect(run(rule, '<r>x<a> <b/> </a></r>')).toBe('x<b/>');
  });

  it('hands values to templates, by name and by match', () => {
    const rules = `<xsl:template match="/"><xsl:call-template name="t">
        <xsl:with-param name="a" select="1"/><xsl:with-param name="unknown" select="1"/>
        <xsl:with-param name="c"><x/><xsl:call-template name="u"/></xsl:with-param>
      </xsl:call-template><xsl:apply-templates select="r"><xsl:with-param name="p" select="'q'"/>
      </xsl:apply-templates></xsl:template>
      <xsl:template name="t"><xsl:param name="a"/><xsl:param name="b" select="$a + 1"/>
        <xsl:param name="c"/><t b="{$b}" c="{$c}"><xsl:copy-of select="$c"/></t></xsl:template>
      <xsl:template name="u">u</xsl:template>
      <xsl:template match="r"><xsl:param name="p"/><r p="{$p}"/></xsl:template>`;
    expect(run(rules, '<r/>')).toBe('<t b="2" c="u"><x/>u</t><r p="q"/>');
  });

  it('sorts', () => {
    const body = (sort: string) =>
      template(
        `<xsl:for-each select="r/v">${sort}<v p="{position()}"><xsl:value-of select="."/></v></xsl:for-each>`,
      );
    const input = '<r><v>10</v><v>9</v><v>x</v><v>100</v></r>';
    const order = (sort: string) =>
      run(body(sort), input).match(/>\w+</g)!.join('').replace(/[<>]+/g, ' ');
    expect(order('<xsl:sort select="."/>')).toBe(' 10 100 9 x ');
    expect(order('<xsl:sort select="." data-type="number"/>')).toBe(' x 9 10 100 ');
    expect(order('<xsl:sort select="." data-type="number" order="descending"/>')).toBe(
      ' 100 10 9 x ',
    );
  });

  it('has global variables in any order, and parameters that are expressions', () => {
    const rules = `<xsl:output method="text"/><xsl:variable name="a" select="concat($b, $p)"/>
      <xsl:variable name="b"><xsl:choose><xsl:when test="$p = 1">one</xsl:when>
      <xsl:otherwise><xsl:call-template name="other"/></xsl:otherwise></xsl:choose></xsl:variable>
      <xsl:param name="p" select="p"/><xsl:template name="other">other</xsl:template>
      <xsl:template match="/"><xsl:value-of select="$a"/></xsl:template>`;
    expect(run(rules, '<r/>')).toBe('other');
    expect(run(rules, '<r/>', { p: '1' })).toBe('one1');
    expect(run(rules, '<r/>', { p: "'x y'", ignored: '2' })).toBe('otherx y');
  });

  it('includes other stylesheets', () => {
    const more = { other: `${START}<xsl:template name="t">there</xsl:template></xsl:stylesheet>` };
    const rules = '<xsl:include href="other"/>' + template('<xsl:call-template name="t"/>');
    expect(run(rules, '<r/>', {}, more)).toBe('there');
  });

  // libxslt does, and has a limit of 3000 to begin with.
  it.skipIf(isReference)('does not run out of stack when a template calls itself', () => {
    const rules = `<xsl:output method="text"/>
      <xsl:template match="/"><xsl:call-template name="last"><xsl:with-param name="n" select="50000"/>
        </xsl:call-template>,<xsl:call-template name="within"><xsl:with-param name="n" select="50000"/>
        </xsl:call-template></xsl:template>
      <xsl:template name="last"><xsl:param name="n"/><xsl:choose>
        <xsl:when test="$n = 0">end</xsl:when>
        <xsl:otherwise><xsl:call-template name="last"><xsl:with-param name="n" select="$n - 1"/>
        </xsl:call-template></xsl:otherwise></xsl:choose></xsl:template>
      <xsl:template name="within"><xsl:param name="n"/><xsl:variable name="rest"><xsl:if test="$n > 0">
        <xsl:call-template name="within"><xsl:with-param name="n" select="$n - 1"/>
        </xsl:call-template></xsl:if></xsl:variable>
        <xsl:value-of select="$rest + 1"/></xsl:template>`;
    expect(run(rules, '<r/>')).toBe('end,NaN');
  });

  it('ends one that never does', () => {
    const rules = `<xsl:template match="/"><xsl:call-template name="t"/></xsl:template>
      <xsl:template name="t"><xsl:call-template name="t"/></xsl:template>`;
    expect(() => run(rules, '<r/>')).toThrow('without an end');
  });

  it.each([
    ['<xsl:import href="x"/>', '<xsl:import>: not supported'],
    [template('<xsl:number/>'), '<xsl:number>: not supported'],
    [template('<xsl:apply-templates mode="m"/>'), 'mode is not supported'],
    [template('<xsl:call-template name="no"/>'), 'no template has the name no'],
    [template('<xsl:value-of/>'), '<xsl:value-of>: no select'],
    ['<xsl:template match="a[1]"/>', "The pattern 'a[1]' is not supported"],
    ['<xsl:template name="a"/><xsl:template name="a"/>', 'is there twice'],
    ['<xsl:include href="no"/>', 'No stylesheet no'],
    ['<xsl:output method="html"/>', 'method html'],
  ])('refuses %s', (content, message) => {
    expect(() => run(content, '<r/>')).toThrow(message);
  });
});

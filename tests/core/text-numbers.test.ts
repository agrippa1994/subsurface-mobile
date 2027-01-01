// AI-generated (Claude)
// strtod.ts, format.ts and time.ts: numbers and dates from and to text. Upstream has no tests of
// its own for them. What is expected here is what the C functions give.

import { afterEach, describe, expect, it } from 'vitest';

import * as format from '../../modules/ssrf-core/src/core/format';
import { defaultPrefs, prefs } from '../../modules/ssrf-core/src/core/prefs';
import * as strtod from '../../modules/ssrf-core/src/core/strtod';
import * as time from '../../modules/ssrf-core/src/core/time';
import { createLocation } from '../../modules/ssrf-core/src/core/units';

describe('reading numbers', () => {
  it.each([
    ['12.3 m', 12.3, 4],
    [' -0.5', -0.5, 5],
    ['+7', 7, 2],
    ['1.5e3x', 1500, 5],
    ['25e-1', 2.5, 5],
    ['1e', 1, 1],
    ['1e+', 1, 1],
    ['1.2.3', 1.2, 3],
    ['.5', 0.5, 2],
    ['5.', 5, 2],
    ['3,5', 3, 1],
    ['m', 0, 0],
    ['', 0, 0],
    ['-', 0, 0],
  ])('strtod("%s")', (text, value, end) => {
    expect(strtod.asciiStrtod(text)).toBe(value);
    expect(strtod.strtodEnd).toBe(end);
  });

  it('takes a comma if asked to', () => {
    expect(strtod.permissiveStrtod('3,5 kg')).toBe(3.5);
    expect(strtod.strtodEnd).toBe(3);
  });

  it.each([
    ['42%', 42],
    [' -7', -7],
    ['x', 0],
    ['4294967297', 1],
    ['2147483648', -2147483648],
    ['99999999999999999999', -1],
  ])('atoi("%s")', (text, value) => {
    expect(strtod.atoi(text)).toBe(value);
  });

  it.each([
    ['ec2bbc32', 0xec2bbc32],
    ['  1f', 0x1f],
    ['0xFF', 255],
    ['0x', 0],
    ['1ffffffff', 0xffffffff],
    ['11111111111111111', 0xffffffff],
    ['-1', 0xffffffff],
    ['zz', 0],
  ])('strtoul("%s", 16)', (text, value) => {
    expect(strtod.parseHex(text)).toBe(value);
  });

  it.each([
    ['77:54 min', '::', [77, 54]],
    ['1:02:03', '::', [1, 2, 3]],
    ['2014-04-01 10:00:59', '-- ::', [2014, 4, 1, 10, 0, 59]],
    ['2014-04-01', '-- ::', [2014, 4, 1]],
    ['2014-04-01T10:00', '-- ::', [2014, 4, 1]],
    ['5 :6', '::', [5]],
    ['5: 6', '::', [5, 6]],
    ['', '::', []],
    ['min', '::', []],
  ])('sscanf("%s", "%s")', (text, separators, values) => {
    const count = strtod.scanInts(text, separators);
    expect(strtod.scanned.slice(0, count)).toEqual(values);
  });
});

describe('writing numbers', () => {
  afterEach(() => {
    prefs.coordinatesTraditional = defaultPrefs().coordinatesTraditional;
  });

  it.each([
    [0, '0.0'],
    [12300, '12.3'],
    [12340, '12.34'],
    [12345, '12.345'],
    [12005, '12.005'],
    [12050, '12.05'],
    [-1500, '-1.5'],
    [-7, '-0.007'],
    [200000, '200.0'],
  ])('put_milli(%d)', (value, text) => {
    expect(format.putMilli('<', value, '>')).toBe(`<${text}>`);
  });

  it.each([
    [0.5, 0, '0'],
    [1.5, 0, '2'],
    [2.5, 0, '2'],
    [0.25, 1, '0.2'],
    [0.75, 1, '0.8'],
    [0.125, 2, '0.12'],
    [-0.25, 1, '-0.2'],
    [0.15, 1, '0.1'],
    [1.005, 2, '1.00'],
    [-0.04, 1, '-0.0'],
    [1234.5678, 3, '1234.568'],
  ])('"%%.nf" of %d with %d decimals', (value, decimals, text) => {
    expect(format.formatFixed(value, decimals)).toBe(text);
  });

  it('writes a duration, and a negative one as C does', () => {
    expect(format.minutesAndSeconds(4674)).toBe('77:54');
    expect(format.minutesAndSeconds(-1)).toBe('71582788:15');
  });

  it('quotes for XML', () => {
    const text = 'a<b>&"c"\'d\'\n\t\u0001ä';
    expect(format.quoted(text, true)).toBe('a&lt;b&gt;&amp;&quot;c&quot;&apos;d&apos;\n\t?ä');
    expect(format.quoted(text, false)).toBe('a&lt;b&gt;&amp;"c"\'d\'\n\t?ä');
    expect(format.quoted('a\nb', false, true)).toBe('a<br>b');
  });

  it('writes coordinates in both ways', () => {
    const sydney = createLocation(-33.984807, 151.266423);
    expect(format.putLocation(sydney, '<', '>')).toBe('<-33.984807 151.266423>');
    prefs.coordinatesTraditional = true;
    expect(format.printGpsCoords(sydney)).toBe('33°59\'05.305"S 151°15\'59.123"E');
    prefs.coordinatesTraditional = false;
    expect(format.printGpsCoords(sydney)).toBe('-33.984807 151.266423');
    expect(format.printGpsCoords({ lat: 0, lon: 0 })).toBe('');
  });
});

describe('dates', () => {
  it('agrees with Date from 1904 to 2099', () => {
    for (
      let day = Date.UTC(1904, 0, 1);
      day < Date.UTC(2100, 0, 1);
      day += 86_400_000 * 13 + 7000
    ) {
      if (day === 0) continue;
      const date = new Date(day);
      const tm = time.utcMkdate(day / 1000);
      expect(time.formatDatetime(day / 1000)).toBe(
        date.toISOString().slice(0, 19).replace('T', ' '),
      );
      expect(tm.wday).toBe(date.getUTCDay());
      expect(time.utcMktime(tm)).toBe(day / 1000);
    }
  });

  it('takes years of two digits and refuses what is no date', () => {
    const tm = { ...time.emptyTm(), year: 14, mon: 3, mday: 1 };
    expect(time.utcMktime(tm)).toBe(Date.UTC(2014, 3, 1) / 1000);
    expect(time.utcMktime({ ...tm, year: 2150 })).toBe(0);
    expect(time.utcMktime({ ...tm, mon: 12 })).toBe(0);
    expect(time.utcMktime({ ...tm, hour: -1 })).toBe(0);
  });

  it('reads a date and time, or seconds', () => {
    expect(time.parseDatetime('2014-04-01 10:00:00')).toBe(Date.UTC(2014, 3, 1, 10) / 1000);
    expect(time.parseDatetime('12345')).toBe(12345);
    expect(time.parseDatetime('2014-04-01')).toBe(0);
    expect(time.parseDatetime('')).toBe(0);
  });
});

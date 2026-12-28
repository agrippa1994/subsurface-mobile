// AI-generated (Claude)
import { describe, expect, it } from 'vitest';

import { inGerman } from '../../tests/harness/german';
import { englishGasName, formatPo2, gasName, mixOf } from './gas';

const mix = (o2Permille: number, hePermille = 0) => ({ o2Permille, hePermille });

describe('gas names', () => {
  it.each([
    [0, 'Air'],
    [205, 'EAN21'],
    [208, 'Air'],
    [209, 'Air'],
    [210, 'Air'],
    [211, 'EAN21'],
    [320, 'EAN32'],
    [989, 'EAN99'],
    [990, 'Oxygen'],
    [1000, 'Oxygen'],
  ])("goes by the core's bounds: %i permille of oxygen", (o2, expected) => {
    expect(gasName(mix(o2))).toBe(expected);
  });

  it('makes helium trimix, over the oxygen of air where none is given', () => {
    expect(gasName(mix(180, 450))).toBe('Trimix 18/45');
    expect(gasName(mix(0, 350))).toBe('Trimix 21/35');
  });

  it('takes whole percents', () => {
    expect(gasName(mixOf(21))).toBe('Air');
    expect(gasName(mixOf(50))).toBe('EAN50');
    expect(gasName(mixOf(100))).toBe('Oxygen');
    expect(gasName(mixOf(15, 50))).toBe('Trimix 15/50');
  });

  // Part of what decides whether a dive in Apple Health is written again.
  it('keeps the English names whatever the language', () => {
    inGerman(() => {
      expect(gasName(mix(0))).toBe('Luft');
      expect([mix(0), mix(320), mix(1000), mix(180, 450)].map(englishGasName)).toEqual([
        'Air',
        'EAN32',
        'Oxygen',
        'Trimix 18/45',
      ]);
    });
  });
});

it('writes a pO2 to the hundredth of a bar', () => {
  expect(formatPo2(1400)).toBe('1.40 bar');
  expect(inGerman(() => formatPo2(906))).toBe('0,91 bar');
});

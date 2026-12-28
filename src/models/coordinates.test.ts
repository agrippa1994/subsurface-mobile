// AI-generated (Claude)
import { describe, expect, it } from 'vitest';

import {
  distanceMeters,
  formatCoordinateInput,
  formatCoordinates,
  isPosition,
  parseCoordinates,
} from './coordinates';

describe('coordinate formatting', () => {
  it('shows hemispheres rather than signs', () => {
    expect(formatCoordinates(47_376_900, 8_541_700)).toBe('47.3769N 8.5417E');
    expect(formatCoordinates(-17_713_100, -149_432_800)).toBe('17.7131S 149.4328W');
  });

  it('seeds the input field so editing round-trips', () => {
    const text = formatCoordinateInput(47_376_900, 8_541_700);
    expect(text).toBe('47.376900, 8.541700');
    expect(parseCoordinates(text)).toEqual({ latUdeg: 47_376_900, lonUdeg: 8_541_700 });
  });

  it('is empty for a site with no position', () => {
    expect(formatCoordinateInput(null, null)).toBe('');
  });
});

describe('coordinate parsing', () => {
  it('reads decimal degrees', () => {
    expect(parseCoordinates('47.3769, 8.5417')).toEqual({ latUdeg: 47_376_900, lonUdeg: 8_541_700 });
    expect(parseCoordinates('47.3769 8.5417')).toEqual({ latUdeg: 47_376_900, lonUdeg: 8_541_700 });
    expect(parseCoordinates('-17.7131, -149.4328')).toEqual({
      latUdeg: -17_713_100,
      lonUdeg: -149_432_800,
    });
  });

  it('reads hemisphere letters on either side', () => {
    expect(parseCoordinates('N47.3769 E8.5417')).toEqual({
      latUdeg: 47_376_900,
      lonUdeg: 8_541_700,
    });
    expect(parseCoordinates('17.7131 S, 149.4328 W')).toEqual({
      latUdeg: -17_713_100,
      lonUdeg: -149_432_800,
    });
  });

  it('reads degrees and decimal minutes', () => {
    const parsed = parseCoordinates("N 47 22.614' E 8 32.502'");
    expect(parsed).not.toBeNull();
    expect(parsed!.latUdeg).toBeCloseTo(47_376_900, -3);
    expect(parsed!.lonUdeg).toBeCloseTo(8_541_700, -3);
  });

  it('reads degrees, minutes and seconds', () => {
    const parsed = parseCoordinates('47 22 36.84 N, 8 32 30.12 E');
    expect(parsed).not.toBeNull();
    expect(parsed!.latUdeg).toBeCloseTo(47_376_900, -3);
    expect(parsed!.lonUdeg).toBeCloseTo(8_541_700, -3);
  });

  it.each([
    '47.3769',
    'N47.3769',
    '47.3769N',
    '47.3769 n',
    'N 47 22.614',
    '47 22.614 N',
    "47deg 22.614'",
    "47º 22.614' N",
    'N 47 22 36.84',
    '47°22\'36.84"N',
  ])('reads %s as a latitude', (latitude) => {
    const parsed = parseCoordinates(`${latitude}, 8.5417`);
    expect(parsed?.latUdeg).toBeCloseTo(47_376_900, -1);
    expect(parsed?.lonUdeg).toBe(8_541_700);
  });

  it('refuses coordinates with text beside them, whose letters are no hemisphere', () => {
    expect(parseCoordinates('7.340746, 134.450729 Wall dive')).toBeNull();
    expect(parseCoordinates('7.340746 South reef, 134.450729')).toBeNull();
    expect(parseCoordinates('N7.340746 E134.450729 West wall')).toBeNull();
    expect(parseCoordinates('7.340746, 134.450729 m')).toBeNull();
    expect(parseCoordinates('7.340746, 134.450729 Стена')).toBeNull();
    expect(parseCoordinates('134.450729 E, 7.340746 N')).toBeNull();
    expect(parseCoordinates('N 7.340746 S, 134.450729')).toBeNull();
  });

  it('reads a decimal comma when it is unambiguous', () => {
    expect(parseCoordinates('47,3769 8,5417')).toEqual({
      latUdeg: 47_376_900,
      lonUdeg: 8_541_700,
    });
  });

  it('rejects what it cannot read, rather than guessing', () => {
    expect(parseCoordinates('')).toBeNull();
    expect(parseCoordinates('somewhere nice')).toBeNull();
    expect(parseCoordinates('47.3769')).toBeNull();
    expect(parseCoordinates('47.3769, 8.5417, 12')).toBeNull();
    expect(parseCoordinates('91.0, 8.5')).toBeNull();
    expect(parseCoordinates('47.0, 181.0')).toBeNull();
    expect(parseCoordinates('47 61.0 N, 8 30.0 E')).toBeNull();
  });
});

it('measures distance', () => {
  // One degree of latitude is about 111 km anywhere on the globe.
  expect(distanceMeters({ lat: 0, lon: 0 }, { lat: 1, lon: 0 })).toBeCloseTo(111_195, -2);
});

it('tells a place from the 0/0 of one that is not known', () => {
  expect(isPosition({ lat: 0, lon: 0 })).toBe(false);
  expect(isPosition({ lat: 0, lon: 6.5 })).toBe(true);
  expect(isPosition({ lat: 91, lon: 1 })).toBe(false);
  expect(isPosition({ lat: Number.NaN, lon: 1 })).toBe(false);
});

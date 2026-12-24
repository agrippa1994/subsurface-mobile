// AI-generated (Claude)
import { describe, expect, it } from 'vitest';

import {
  distanceMeters,
  formatCoordinateInput,
  formatCoordinates,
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
  expect(distanceMeters(0, 0, 1, 0)).toBeCloseTo(111_195, -2);
});

// AI-generated (Claude)
import { describe, expect, it } from 'vitest';

import { inGerman } from '../../tests/harness/german';
import {
  formatDuration,
  formatHours,
  formatHoursClock,
  formatHoursMinutes,
  formatMinutes,
  formatWait,
  spokenDuration,
} from './duration';

const MIN = 60;
const HOUR = 60 * MIN;

describe('formatDuration', () => {
  it('has the seconds, and hours when there are any', () => {
    expect(formatDuration(1800)).toBe('30:00');
    expect(formatDuration(59)).toBe('0:59');
    expect(formatDuration(3661)).toBe('1:01:01');
    expect(formatDuration(-5)).toBe('0:00');
  });
});

describe('hours and minutes', () => {
  it('writes a dive the way it is talked about', () => {
    expect(formatHoursMinutes(47 * MIN + 20)).toBe('47 min');
    expect(formatHoursMinutes(HOUR)).toBe('1 h');
    expect(formatHoursMinutes(72 * MIN)).toBe('1 h 12 min');
    expect(formatHoursMinutes(48_709)).toBe('13 h 32 min');
    expect(formatHoursMinutes(-5)).toBe('0 min');
  });

  it('writes an interval as a clock', () => {
    expect(formatHoursClock(90 * MIN)).toBe('1:30');
    expect(formatHoursClock(5 * MIN)).toBe('0:05');
    expect(formatHoursClock(120 * HOUR)).toBe('120:00');
  });

  it('writes a wait in up to two units, the smaller at a fixed width', () => {
    expect(formatWait(45 * MIN)).toBe('45 min');
    expect(formatWait(125 * MIN)).toBe('2 h 05 min');
    expect(formatWait(31 * HOUR)).toBe('1 d 7 h');
    expect(formatWait(-5 * MIN)).toBe('0 min');
  });

  it('speaks in whole words', () => {
    expect(spokenDuration(42 * MIN + 15)).toBe('42 minutes');
    expect(spokenDuration(HOUR)).toBe('1 hour');
    expect(spokenDuration(61 * MIN)).toBe('1 hour 1 minute');
  });

  // Rounding the minutes after splitting off the hours made these "1 h 60 min" and "1:60".
  it.each([
    [HOUR - 10, '1 h', '1:00', '1 h 00 min', '1 hour'],
    [2 * HOUR - 30, '2 h', '2:00', '2 h 00 min', '2 hours'],
    [24 * HOUR - 1, '24 h', '24:00', '1 d 0 h', '24 hours'],
  ])('never has 60 minutes: %i s', (seconds, short, clock, wait, spoken) => {
    expect(formatHoursMinutes(seconds)).toBe(short);
    expect(formatHoursClock(seconds)).toBe(clock);
    expect(formatWait(seconds)).toBe(wait);
    expect(spokenDuration(seconds)).toBe(spoken);
  });
});

describe('one unit', () => {
  it('counts stops in minutes, however many', () => {
    expect(formatMinutes(3 * MIN)).toBe('3 min');
    expect(formatMinutes(75 * MIN)).toBe('75 min');
  });

  it('gives total hours one decimal below ten, none above', () => {
    expect(formatHours(0)).toBe('0 h');
    expect(formatHours(7.5 * HOUR)).toBe('7.5 h');
    expect(inGerman(() => formatHours(7.5 * HOUR))).toBe('7,5 h');
    expect(formatHours(184.4 * HOUR)).toBe('184 h');
  });
});

// AI-generated (Claude)
import { describe, expect, it, vi } from 'vitest';

import { inZone } from '../../tests/harness/zone';
import { instantOf, nowWhen, wallClockOf, zoneOf } from './wall-clock';

const wall = (...fields: [number, number, number, number?, number?]) => {
  const [year, month, day, hour = 0, minute = 0] = fields;
  return Date.UTC(year, month - 1, day, hour, minute) / 1000;
};

describe('instantOf', () => {
  it('takes the zone the computer noted', () => {
    expect(instantOf(wall(2024, 7, 1, 10), 7200)).toBe(Date.UTC(2024, 6, 1, 8));
  });

  it('takes the zone of the phone on that date otherwise', () => {
    inZone('Europe/Vienna', () => {
      expect(instantOf(wall(2024, 7, 1, 10))).toBe(Date.UTC(2024, 6, 1, 8));
      expect(instantOf(wall(2024, 12, 1, 10))).toBe(Date.UTC(2024, 11, 1, 9));
    });
    inZone('America/New_York', () => {
      expect(instantOf(wall(2024, 7, 1, 10))).toBe(Date.UTC(2024, 6, 1, 14));
    });
  });
});

describe('wallClockOf', () => {
  it('is the way back, also in the hours around a clock change', () => {
    inZone('Europe/Vienna', () => {
      // The clocks went forward on 31 March at 02:00 and back on 27 October at 03:00.
      for (const day of [wall(2024, 3, 31), wall(2024, 10, 27)]) {
        for (const hour of [0, 1, 4, 5, 12, 23]) {
          const when = day + hour * 3600 + 1800;
          expect(wallClockOf(instantOf(when))).toBe(when);
        }
      }
    });
  });
});

describe('nowWhen', () => {
  it('is the time on the wall, to the minute', () => {
    vi.useFakeTimers({ now: Date.UTC(2026, 10, 6, 12, 1, 30) });
    try {
      expect(inZone('Africa/Cairo', nowWhen)).toBe(wall(2026, 11, 6, 14, 1));
      expect(inZone('America/New_York', nowWhen)).toBe(wall(2026, 11, 6, 7, 1));
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('zoneOf', () => {
  it('knows no zone from the core\'s "none"', () => {
    expect(zoneOf({ timezoneOffset: -18_000 })).toBe(-18_000);
    expect(zoneOf({ timezoneOffset: 0 })).toBe(0);
    expect(zoneOf({ timezoneOffset: 2147483647 })).toBeNull();
    expect(zoneOf(undefined)).toBeNull();
  });
});

// AI-generated (Claude)
import { describe, expect, it } from 'vitest';

import { HE_RANGE, MIX_PRESETS, O2_RANGE, patchMix } from './mix-input';

describe('patchMix', () => {
  it('leaves the other part alone while there is room for it', () => {
    expect(patchMix({ o2Percent: 21, hePercent: 0 }, { o2Percent: 32 })).toEqual({ o2Percent: 32, hePercent: 0 });
    expect(patchMix({ o2Percent: 21, hePercent: 0 }, { hePercent: 35 })).toEqual({ o2Percent: 21, hePercent: 35 });
  });

  it('keeps what was asked for and lets the other part give way', () => {
    expect(patchMix({ o2Percent: 21, hePercent: 60 }, { o2Percent: 50 })).toEqual({ o2Percent: 50, hePercent: 50 });
    expect(patchMix({ o2Percent: 50, hePercent: 0 }, { hePercent: 80 })).toEqual({ o2Percent: 20, hePercent: 80 });
  });

  it('keeps the rest of what carries the mix', () => {
    const cylinder = { key: 'a', fillMbar: 200000, o2Percent: 21, hePercent: 0 };
    expect(patchMix(cylinder, { fillMbar: 100000 })).toEqual({ ...cylinder, fillMbar: 100000 });
    expect(patchMix(cylinder, { hePercent: 90 })).toEqual({ ...cylinder, o2Percent: 10, hePercent: 90 });
  });

  it('never has to leave the ranges of the steppers', () => {
    expect(patchMix({ o2Percent: O2_RANGE.min, hePercent: 0 }, { hePercent: HE_RANGE.max }).o2Percent).toBe(
      O2_RANGE.min,
    );
    expect(patchMix({ o2Percent: 21, hePercent: HE_RANGE.max }, { o2Percent: O2_RANGE.max }).hePercent).toBe(
      HE_RANGE.min,
    );
  });
});

it('offers only mixes that add up', () => {
  for (const preset of MIX_PRESETS) {
    expect(patchMix(preset, preset)).toEqual(preset);
  }
});

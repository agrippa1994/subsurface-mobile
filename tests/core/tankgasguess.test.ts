// AI-generated (Claude)
// Port of subsurface/tests/testtankgasguess.cpp, every case of it.

import { describe, expect, it } from 'vitest';

import { applyTankGasGuesses, DcTankUsage } from '../../modules/ssrf-core/src/core/libdivecomputer';
import {
  guessTankGasmixes,
  type TankGasSample,
} from '../../modules/ssrf-core/src/core/tankgasguess';

const TANKS = 4;
const SAMPLES = 60;

/** Samples of four tanks, without gas mixes or readings. */
class Trace {
  readonly samples: TankGasSample[] = Array.from({ length: SAMPLES }, () => ({
    gasmix: -1,
    pressure: new Array<number>(TANKS).fill(0),
  }));

  /** Gas mix `gasmix` from sample `from` up to (not including) sample `to`. */
  breathe(from: number, to: number, gasmix: number): this {
    for (let n = from; n < to; n += 1) this.samples[n].gasmix = gasmix;
    return this;
  }

  /** Tank `tank` reads `start` mbar at sample `from`, dropping by `step` mbar per sample. */
  reading(tank: number, from: number, to: number, start: number, step: number): this {
    for (let n = from; n < to; n += 1) this.samples[n].pressure[tank] = start - step * (n - from);
    return this;
  }

  guess(sidemount: boolean[] = [false, false, false, false], ngases = 3): number[] {
    return guessTankGasmixes(this.samples, sidemount, ngases);
  }
}

const SIDEMOUNT_PAIR = [true, true, false, false];

describe('guessing the gas mix of each tank', () => {
  // Until the switch, the transmitters of the stages read what is left in their regulators.
  it('a sidemount pair, and stages with their valves closed until the switch', () => {
    const t = new Trace()
      .breathe(0, 30, 2)
      .breathe(30, 45, 1)
      .breathe(45, 60, 0)
      .reading(0, 0, 30, 200000, 1000)
      .reading(0, 30, 60, 171000, 0)
      .reading(1, 0, 30, 205000, 1000)
      .reading(1, 30, 60, 176000, 0)
      .reading(2, 0, 30, 120000, 1000)
      .reading(2, 30, 45, 190000, 2000)
      .reading(2, 45, 60, 162000, 0)
      .reading(3, 0, 45, 110000, 0)
      .reading(3, 45, 60, 150000, 2000);
    expect(t.guess(SIDEMOUNT_PAIR)).toEqual([2, 2, 1, 0]);
    // Without the sidemount flag, each tank still gets the gas mix it was breathed on.
    expect(t.guess()).toEqual([2, 2, 1, 0]);
  });

  it('cave staging, all tanks on one gas', () => {
    const t = new Trace()
      .breathe(0, 60, 0)
      .reading(0, 0, 20, 200000, 2000)
      .reading(0, 20, 60, 162000, 0)
      .reading(1, 0, 20, 200000, 0)
      .reading(1, 20, 60, 200000, 1000)
      .reading(2, 0, 40, 190000, 0)
      .reading(2, 40, 60, 190000, 2000)
      .reading(3, 0, 60, 190000, 500);
    expect(t.guess(SIDEMOUNT_PAIR)).toEqual([0, 0, 0, 0]);
  });

  it('an open stage that only cooled down in the water', () => {
    const t = new Trace()
      .breathe(0, 45, 2)
      .breathe(45, 60, 1)
      .reading(0, 0, 60, 200000, 1000)
      .reading(1, 0, 10, 200000, 1300)
      .reading(1, 10, 60, 187000, 0);
    expect(t.guess()).toEqual([2, -1, -1, -1]);
  });

  it('a stage charged at the surface and closed until the gas switch', () => {
    const t = new Trace()
      .breathe(0, 30, 2)
      .breathe(30, 60, 1)
      .reading(0, 0, 30, 200000, 1500)
      .reading(0, 30, 60, 156500, 0)
      .reading(2, 0, 30, 200000, 3000)
      .reading(2, 30, 60, 190000, 1000);
    expect(t.guess()).toEqual([2, -1, 1, -1]);
  });

  // Only what the reopening makes up for is taken back.
  it('a valve drill', () => {
    const t = new Trace()
      .breathe(0, 60, 0)
      .reading(0, 0, 20, 200000, 1500)
      .reading(0, 20, 30, 170000, 3000)
      .reading(0, 30, 60, 170000, 500);
    expect(t.guess()).toEqual([0, -1, -1, -1]);
  });

  it('a rise takes back the most recent drops first', () => {
    const t = new Trace()
      .breathe(0, 30, 1)
      .breathe(30, 60, 0)
      .reading(0, 0, 45, 200000, 1000)
      .reading(0, 45, 60, 170000, 0);
    expect(t.guess()).toEqual([1, -1, -1, -1]);

    // 25 bar also takes back 10 of the 29 bar on gas mix 1, which leaves too little.
    const cross = new Trace()
      .breathe(0, 30, 1)
      .breathe(30, 60, 0)
      .reading(0, 0, 45, 200000, 1000)
      .reading(0, 45, 60, 181000, 0);
    expect(cross.guess()).toEqual([-1, -1, -1, -1]);
  });

  it('about as much on two gas mixes is no guess', () => {
    const t = new Trace().breathe(0, 30, 1).breathe(30, 60, 0).reading(0, 0, 60, 200000, 1000);
    expect(t.guess()).toEqual([-1, -1, -1, -1]);
  });

  it('a side of a sidemount pair that was barely breathed goes with the other', () => {
    const t = new Trace()
      .breathe(0, 60, 2)
      .reading(0, 0, 60, 200000, 1000)
      .reading(1, 0, 50, 200000, 0)
      .reading(1, 50, 60, 200000, 100);
    expect(t.guess(SIDEMOUNT_PAIR)).toEqual([2, 2, -1, -1]);
    expect(t.guess()).toEqual([2, -1, -1, -1]);
  });

  it('a sidemount pair that only reaches the minimum together', () => {
    const t = new Trace()
      .breathe(0, 60, 2)
      .reading(0, 0, 13, 200000, 1000)
      .reading(0, 13, 60, 188000, 0)
      .reading(1, 0, 13, 200000, 1000)
      .reading(1, 13, 60, 188000, 0);
    expect(t.guess(SIDEMOUNT_PAIR)).toEqual([2, 2, -1, -1]);
    expect(t.guess()).toEqual([-1, -1, -1, -1]);
  });

  it('more than two sidemount tanks count on their own', () => {
    const t = new Trace()
      .breathe(0, 40, 2)
      .breathe(40, 60, 1)
      .reading(0, 0, 40, 200000, 1000)
      .reading(0, 40, 60, 161000, 0)
      .reading(1, 0, 40, 200000, 1000)
      .reading(1, 40, 60, 161000, 0)
      .reading(2, 0, 40, 200000, 0)
      .reading(2, 40, 60, 200000, 1100)
      .reading(3, 0, 40, 200000, 0)
      .reading(3, 40, 60, 200000, 1100);
    expect(t.guess([true, true, true, true])).toEqual([2, 2, 1, 1]);
  });

  it('two sidemount tanks on different gas mixes', () => {
    const t = new Trace()
      .breathe(0, 45, 0)
      .breathe(45, 60, 1)
      .reading(0, 0, 45, 200000, 1000)
      .reading(0, 45, 60, 156000, 0)
      .reading(1, 0, 45, 200000, 0)
      .reading(1, 45, 60, 200000, 1500);
    expect(t.guess(SIDEMOUNT_PAIR)).toEqual([0, 1, -1, -1]);

    // Too little to be linked on its own, but more on gas mix 1 than on gas mix 0.
    const below = new Trace()
      .breathe(0, 45, 0)
      .breathe(45, 60, 1)
      .reading(0, 0, 45, 200000, 1000)
      .reading(0, 45, 60, 156000, 0)
      .reading(1, 0, 46, 200000, 0)
      .reading(1, 46, 60, 200000, 1450);
    expect(below.guess(SIDEMOUNT_PAIR)).toEqual([0, -1, -1, -1]);
  });

  it('the limits are inclusive', () => {
    const t = new Trace()
      .breathe(0, 30, 1)
      .breathe(30, 60, 0)
      // 20 bar on gas mix 0
      .reading(0, 0, 31, 200000, 0)
      .reading(0, 31, 60, 180000, 0)
      // 10 bar on gas mix 1, and 20 bar on gas mix 0
      .reading(1, 0, 1, 200000, 0)
      .reading(1, 1, 31, 190000, 0)
      .reading(1, 31, 60, 170000, 0)
      // 1 mbar less than 20 bar on gas mix 0
      .reading(2, 0, 31, 200000, 0)
      .reading(2, 31, 60, 180001, 0)
      // 1 mbar more than 10 bar on gas mix 1, and 20 bar on gas mix 0
      .reading(3, 0, 1, 200000, 0)
      .reading(3, 1, 31, 189999, 0)
      .reading(3, 31, 60, 169999, 0);
    expect(t.guess()).toEqual([0, 0, -1, -1]);
  });

  it('a gas change while readings are missing', () => {
    const t = new Trace()
      .breathe(0, 60, 0)
      .breathe(20, 40, 1)
      .reading(0, 0, 10, 200000, 0)
      .reading(0, 50, 60, 170000, 0);
    expect(t.guess()).toEqual([-1, -1, -1, -1]);

    // If the gas mix stays the same across the missing readings, the drop counts.
    const same = new Trace()
      .breathe(0, 60, 1)
      .reading(0, 0, 10, 200000, 0)
      .reading(0, 50, 60, 170000, 0);
    expect(same.guess()).toEqual([1, -1, -1, -1]);
  });

  it('no gas mixes, or the one in use not known', () => {
    const t = new Trace().reading(0, 0, 60, 200000, 1000);
    expect(t.guess()).toEqual([-1, -1, -1, -1]);
    t.breathe(0, 60, 0);
    expect(t.guess([false, false, false, false], 0)).toEqual([-1, -1, -1, -1]);
  });
});

// In C++ this changes the links in place and tells whether it did. Here: the new ones, or null.
describe('adding the guesses to the links of the dive computer', () => {
  const none = [DcTankUsage.NONE, DcTankUsage.NONE, DcTankUsage.NONE];

  it('keeps a link of the dive computer, even if the guess differs', () => {
    expect(applyTankGasGuesses([2, -1, -1], [0, 1, 1], none, 3)).toEqual([2, 1, 1]);
  });

  it('leaves out an excluded tank', () => {
    const usage = [DcTankUsage.NONE, DcTankUsage.EXCLUDED];
    expect(applyTankGasGuesses([-1, -1], [1, 0], usage, 2)).toEqual([1, -1]);
  });

  it('changes nothing if the guesses only confirm the order, or are none', () => {
    expect(applyTankGasGuesses([-1, -1], [0, 1], none, 2)).toBeNull();
    expect(applyTankGasGuesses([-1, -1], [-1, -1], none, 2)).toBeNull();
  });
});

// AI-generated (Claude)
// Port of core/tankgasguess.{h,cpp}: guesses which gas mix each tank was breathed on, from how
// much its pressure dropped while each gas mix was in use.

/** mbar. The least a tank must lose on a gas mix to be linked to it. */
export const TANK_GAS_GUESS_MINIMUM_USE = 20000;

/** One sample: the gas mix in use (-1 for none), and the mbar of each tank (0 for no reading). */
export type TankGasSample = { gasmix: number; pressure: number[] };

const zeros = (count: number): number[] => new Array<number>(count).fill(0);

/** The mbar a tank lost on each gas mix. */
function useOfTank(samples: readonly TankGasSample[], tank: number, ngases: number): number[] {
  const use = zeros(ngases);
  // The drops so far, and the gas mix each counted for (-1 for none).
  const drops: { gasmix: number; drop: number }[] = [];
  let previous = 0;
  let previousGasmix = -1;
  let changed = false;
  for (const sample of samples) {
    if (sample.gasmix !== previousGasmix) changed = true;
    const pressure = sample.pressure[tank] ?? 0;
    if (!pressure) continue;
    if (previous && pressure < previous) {
      const known = !changed && sample.gasmix >= 0 && sample.gasmix < ngases;
      const gasmix = known ? sample.gasmix : -1;
      drops.push({ gasmix, drop: previous - pressure });
      if (gasmix >= 0) use[gasmix] += previous - pressure;
    } else if (previous && pressure > previous) {
      let rise = pressure - previous;
      while (rise > 0 && drops.length > 0) {
        const last = drops[drops.length - 1];
        const taken = Math.min(rise, last.drop);
        if (last.gasmix >= 0) use[last.gasmix] -= taken;
        last.drop -= taken;
        rise -= taken;
        if (!last.drop) drops.pop();
      }
    }
    previous = pressure;
    previousGasmix = sample.gasmix;
    changed = false;
  }
  return use;
}

/** The gas mix a use links to: enough of it, and at least twice that of any other. Or -1. */
function link(use: readonly number[]): number {
  if (use.length === 0) return -1;
  const most = Math.max(...use);
  const best = use.indexOf(most);
  const second = use.reduce((max, u, gasmix) => (gasmix === best ? max : Math.max(max, u)), 0);
  return most >= TANK_GAS_GUESS_MINIMUM_USE && most >= 2 * second ? best : -1;
}

/**
 * The gas mix of each tank, -1 for none.
 *
 * Each drop from one reading of a tank to the next counts for the gas mix in use, if that did
 * not change in between, including the samples without a reading. A rise takes back the most
 * recent drops, as much as it makes up for: when a closed valve is opened, the reading jumps
 * back up from the pressure left in the regulator, which drops as it bleeds down or cools.
 *
 * Exactly two tanks flagged as sidemount are taken for a pair breathed alternately on the same
 * gas mix, and count together, unless either on its own links to another gas mix or lost more
 * on another one: Shearwater's flag the tanks whose pressures the diver chose to add up, which
 * may be on different gas mixes. Of more than two, the pairs are not known.
 *
 * The minimum is above the 13 bar or so that a 200 bar tank loses as it cools by 20 °C, so an
 * open stage that is carried but not breathed is not usually linked. The guess is wrong for a
 * tank somebody else breathes, and for a charged and closed regulator that bleeds down.
 */
export function guessTankGasmixes(
  samples: readonly TankGasSample[],
  sidemount: readonly boolean[],
  ngases: number,
): number[] {
  const uses = sidemount.map((_, tank) => useOfTank(samples, tank, ngases));
  const links = uses.map(link);

  const pair = uses.filter((_, tank) => sidemount[tank]);
  if (pair.length !== 2) return links;
  const together = link(pair[0].map((use, gasmix) => use + pair[1][gasmix]));
  const agrees = uses.every(
    (use, tank) =>
      !sidemount[tank] ||
      ((links[tank] < 0 || links[tank] === together) &&
        (together < 0 || use.every((u) => u <= use[together]))),
  );
  return agrees ? links.map((own, tank) => (sidemount[tank] ? together : own)) : links;
}

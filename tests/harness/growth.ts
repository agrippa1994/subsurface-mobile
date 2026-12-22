// AI-generated (Claude)
// Performance limits that hold on any machine.
//
// A limit in milliseconds says as much about the machine and what else it runs as about
// the code: a busy CI runner fails it, a fast desktop hides a real regression. What
// matters is the shape - that ten times the input does not cost a hundred times the work -
// and both sides of a ratio slow down together.

/**
 * How many times longer `large` takes than `small`. The two take turns, and the fastest
 * pass of each counts: a pause can only ever make a pass slower.
 */
export async function growth(
  small: () => unknown,
  large: () => unknown,
  passes = 7,
): Promise<number> {
  const fastest = [Infinity, Infinity];
  for (let pass = 0; pass < passes; pass += 1) {
    for (const [side, work] of [small, large].entries()) {
      const started = performance.now();
      await work();
      fastest[side] = Math.min(fastest[side], performance.now() - started);
    }
  }
  return fastest[1] / fastest[0];
}

/** For ten times the input: linear work with room for noise. Quadratic would be 100. */
export const LINEAR_FOR_TEN = 30;
/** For work that should not depend on the size of the input at all. */
export const CONSTANT = 3;

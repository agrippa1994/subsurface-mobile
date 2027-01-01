// AI-generated (Claude)
// C++ arithmetic, where JavaScript's differs. The ported code calls these so that a result
// comes out as the desktop's does, to the last unit.

/** `lrint()` in the default rounding mode: half to even, where Math.round goes up. */
export function lrint(value: number): number {
  const floor = Math.floor(value);
  const rest = value - floor;
  // `+ 0` turns -0 into 0, which JSON and Object.is would tell apart.
  if (rest < 0.5) return floor + 0;
  if (rest > 0.5) return floor + 1 + 0;
  return (floor % 2 === 0 ? floor : floor + 1) + 0;
}

/** `round()`, `lround()`, `llround()`: half away from zero. */
export function lround(value: number): number {
  return (value < 0 ? -Math.floor(-value + 0.5) : Math.floor(value + 0.5)) + 0;
}

/** Integer division, which cuts towards zero. */
export function idiv(a: number, b: number): number {
  return Math.trunc(a / b) + 0;
}

/** `static_cast<int>(double)`. */
export function toInt(value: number): number {
  return Math.trunc(value) + 0;
}

export function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

/** interpolate.h for the integer types: `part` of the way through `whole`, from a to b. */
export function interpolate(a: number, b: number, part: number, whole: number): number {
  if (whole) {
    return lrint((a * (whole - part) + b * part) / whole);
  }
  return idiv(a + b, 2);
}

/** `std::string`'s order: by UTF-8 byte, which is by code point and not by UTF-16 unit. */
export function compareStrings(a: string, b: string): number {
  if (a === b) return 0;
  const length = Math.min(a.length, b.length);
  for (let i = 0; i < length; i += 1) {
    const x = a.charCodeAt(i);
    const y = b.charCodeAt(i);
    if (x !== y) {
      // A surrogate stands for a code point above every other unit.
      const highX = x >= 0xd800 && x <= 0xdfff;
      const highY = y >= 0xd800 && y <= 0xdfff;
      return highX === highY ? x - y : highX ? 1 : -1;
    }
  }
  return a.length - b.length;
}

/** `std::lower_bound`: the first index whose item is not before. `compare(item) < 0` is before. */
export function lowerBound<T>(items: readonly T[], compare: (item: T) => number): number {
  let from = 0;
  let to = items.length;
  while (from < to) {
    const middle = (from + to) >>> 1;
    if (compare(items[middle]) < 0) {
      from = middle + 1;
    } else {
      to = middle;
    }
  }
  return from;
}

/** `std::upper_bound`: the first index whose item is after. */
export function upperBound<T>(items: readonly T[], compare: (item: T) => number): number {
  return lowerBound(items, (item) => (compare(item) <= 0 ? -1 : 1));
}

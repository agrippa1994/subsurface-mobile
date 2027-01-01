// AI-generated (Claude)
// Port of bindings/fnv1a.h: a hash of a run of numbers, to tell whether they are still the
// same. FNV-1a, a value at a time instead of a byte, so the high half is mixed back in.
//
// The state has 64 bits, kept as two halves: with a BigInt per value, hashing a log of
// 600,000 samples would take seconds.

const TWO_32 = 4294967296;
/** The prime is 2^40 + 435. */
const PRIME_LOW = 435;

const hex = (half: number): string => half.toString(16).padStart(8, '0');

export class Fnv1a {
  private high = 0xcbf29ce4;
  private low = 0x84222325;

  /** `value` is a whole number that fits 32 bits, signed or not. */
  add(value: number): void {
    const low = (this.low ^ value) >>> 0;
    const high = (value < 0 ? ~this.high : this.high) >>> 0;
    const lowProduct = low * PRIME_LOW;
    this.high = (high * PRIME_LOW + Math.floor(lowProduct / TWO_32) + low * 256) % TWO_32;
    this.low = ((lowProduct >>> 0) ^ this.high) >>> 0;
  }

  /** As 16 hexadecimal digits. */
  toString(): string {
    return hex(this.high) + hex(this.low);
  }
}

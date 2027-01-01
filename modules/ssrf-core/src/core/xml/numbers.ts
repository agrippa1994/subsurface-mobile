// AI-generated (Claude)
// Numbers in stylesheets, as libxml2 (xpath.c) and libxslt (numbers.c) read and write them.
// The dives of a log depend on them to the last digit, so the steps and their order are
// theirs: 15 digits, and a parser that accepts an exponent.

const POWERS_OF_TEN = [
  1, 1e1, 1e2, 1e3, 1e4, 1e5, 1e6, 1e7, 1e8, 1e9, 1e10, 1e11, 1e12, 1e13, 1e14, 1e15, 1e16, 1e17,
  1e18, 1e19, 1e20, 1e21, 1e22,
];

function powerOfTen(exponent: number): number {
  if (exponent < 0) return 1 / powerOfTen(-exponent);
  return POWERS_OF_TEN[exponent] ?? Math.pow(10, exponent);
}

/** How many digits after the point count, after the zeros there. */
const MAX_FRACTION = 20;

function isDigit(code: number): boolean {
  return code >= 48 && code <= 57;
}

function isBlankCode(code: number): boolean {
  return code === 32 || code === 9 || code === 10 || code === 13;
}

/** xmlXPathStringEvalNumber(): NaN for anything that is not a number as a whole. */
export function parseNumber(text: string): number {
  let at = 0;
  while (isBlankCode(text.charCodeAt(at))) at++;
  const isNegative = text.charCodeAt(at) === 45;
  if (isNegative) at++;

  const start = at;
  let value = 0;
  for (; isDigit(text.charCodeAt(at)); at++) value = value * 10 + (text.charCodeAt(at) - 48);
  const hasInteger = at > start;
  if (text.charCodeAt(at) === 46) {
    at++;
    if (!isDigit(text.charCodeAt(at)) && !hasInteger) return NaN;
    let places = 0;
    for (; text.charCodeAt(at) === 48; at++) places++;
    const max = places + MAX_FRACTION;
    let fraction = 0;
    for (; isDigit(text.charCodeAt(at)) && places < max; at++) {
      fraction = fraction * 10 + (text.charCodeAt(at) - 48);
      places++;
    }
    value += fraction / powerOfTen(places);
    while (isDigit(text.charCodeAt(at))) at++;
  } else if (!hasInteger && !isNegative) {
    // A minus sign alone is zero for libxml2, and so it is here.
    return NaN;
  }

  let exponent = 0;
  if (text.charCodeAt(at) === 101 || text.charCodeAt(at) === 69) {
    at++;
    const sign = text.charCodeAt(at);
    if (sign === 45 || sign === 43) at++;
    for (; isDigit(text.charCodeAt(at)); at++) {
      if (exponent < 1000000) exponent = exponent * 10 + (text.charCodeAt(at) - 48);
    }
    if (sign === 45) exponent = -exponent;
  }
  while (isBlankCode(text.charCodeAt(at))) at++;
  if (at < text.length) return NaN;
  if (isNegative) value = -value;
  return exponent === 0 ? value : value * powerOfTen(exponent);
}

/** xmlXPathFormatNumber(): what string() makes of a number. */
export function numberToString(value: number): string {
  if (Number.isNaN(value)) return 'NaN';
  if (value === Infinity) return 'Infinity';
  if (value === -Infinity) return '-Infinity';
  if (value === 0) return '0';
  if (value === Math.trunc(value) && value > -0x80000000 && value < 0x7fffffff)
    return String(value);

  const size = Math.abs(value);
  if (size > 1e9 || size < 1e-5) {
    const [digits, exponent] = value.toExponential(14).split('e');
    // C has two digits in an exponent at least.
    const places = exponent.slice(1).padStart(2, '0');
    return `${withoutTrailingZeros(digits)}e${exponent[0]}${places}`;
  }
  const integerPlaces = Math.trunc(Math.log10(size));
  const places = integerPlaces > 0 ? 15 - integerPlaces - 1 : 15 - integerPlaces;
  return (value < 0 ? '-' : '') + withoutTrailingZeros(toFixedEven(size, places));
}

function withoutTrailingZeros(digits: string): string {
  if (!digits.includes('.')) return digits;
  let end = digits.length;
  while (digits.charCodeAt(end - 1) === 48) end--;
  if (digits.charCodeAt(end - 1) === 46) end--;
  return digits.slice(0, end);
}

/** What a picture such as `#.##` or `0.0` asks for. */
export type NumberPicture = {
  integerDigits: number;
  fractionDigits: number;
  /** Digits after the point that are left out when they are zero. */
  optionalFraction: number;
};

/** The pictures of our stylesheets have '#', '0' and a point. Null for any other. */
export function parsePicture(picture: string): NumberPicture | null {
  const match = /^#*(0*)(?:\.(0*)(#*))?$/.exec(picture);
  if (match === null || picture === '') return null;
  return {
    integerDigits: match[1].length,
    fractionDigits: match[2]?.length ?? 0,
    optionalFraction: match[3]?.length ?? 0,
  };
}

/** xsltFormatNumberConversion() for such a picture. */
export function formatNumber(value: number, picture: NumberPicture): string {
  if (Number.isNaN(value)) return 'NaN';
  if (value === Infinity) return 'Infinity';
  if (value === -Infinity) return '-Infinity';

  const { integerDigits, fractionDigits, optionalFraction } = picture;
  const scale = powerOfTen(fractionDigits + optionalFraction);
  // To a multiple of the last place. Most such places, 0.1 for one, are not exact in binary,
  // and what is in the middle goes up or down by that: 0.15 is 0.2, but 0.25 is 0.2 too.
  const unit = 1 / scale;
  let size = Math.abs(value) + unit / 2;
  size -= size % unit;
  const integer = Math.floor(size);
  // The sign stays when nothing but zeros is left.
  let out = value < 0 ? '-' : '';
  out += digitsOf(integer, integerDigits);
  if (integer === 0 && integerDigits + fractionDigits === 0) out += '0';

  const fraction = size - integer;
  if (fraction !== 0 || fractionDigits !== 0) {
    let digits = Math.floor(scale * fraction + 0.5);
    let places = fractionDigits + optionalFraction;
    while (places > fractionDigits && digits % 10 < 1) {
      digits /= 10;
      places--;
    }
    out += `.${digitsOf(Math.floor(digits), places)}`;
  }
  return out;
}

/** An integer with at least `places` digits; zero has none of its own. */
function digitsOf(integer: number, places: number): string {
  const digits = integer === 0 ? '' : integer < 1e21 ? String(integer) : BigInt(integer).toString();
  return digits.padStart(places, '0');
}

/**
 * printf's "%.*f" of a positive number up to 1e9. It rounds what is exactly in the middle to the
 * even digit, as a depth of 12.25 m can be, where toFixed() rounds up.
 */
function toFixedEven(value: number, places: number): string {
  const rounded = value.toFixed(places);
  // Only a number with this few binary places can be in the middle.
  if (!Number.isInteger(value * 2 ** (places + 1))) return rounded;
  const exact = value.toFixed(places + 1);
  if (exact.charCodeAt(exact.length - 1) !== 53) return rounded;
  const below = exact.slice(0, places === 0 ? -2 : -1);
  return (below.charCodeAt(below.length - 1) - 48) % 2 === 0 ? below : rounded;
}

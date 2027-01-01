// AI-generated (Claude)
// Port of core/strtod.cpp, and the `atoi()`, `strtoul()` and `sscanf("%d:%d")` the file format
// is read with. All of them read a number at the start of a text and ignore what follows it,
// which is how a unit after a value ("12.3 m") is accepted.

const ZERO = 48;
const NINE = 57;

/** `isspace()` in the C locale. */
export const isSpace = (code: number): boolean => code === 32 || (code >= 9 && code <= 13);

const isDigit = (code: number): boolean => code >= ZERO && code <= NINE;

/** Where the last strtod ended. 0 if there was no number, and its result then is 0. */
export let strtodEnd = 0;

function strtod(text: string, commaIsPoint: boolean): number {
  let at = 0;
  let code = text.charCodeAt(at);
  while (isSpace(code)) code = text.charCodeAt((at += 1));

  let negative = false;
  if (code === 45 || code === 43) {
    negative = code === 45;
    code = text.charCodeAt((at += 1));
  }

  let value = 0.0;
  let decimal = 1.0;
  let numbers = false;
  let dot = false;
  for (; ; code = text.charCodeAt((at += 1))) {
    if (code >= ZERO && code <= NINE) {
      numbers = true;
      value = value * 10 + (code - ZERO);
      if (dot) decimal *= 10;
    } else if (code === 46 || (commaIsPoint && code === 44)) {
      if (dot) break;
      dot = true;
    } else {
      break;
    }
  }
  if (!numbers) {
    strtodEnd = 0;
    return 0.0;
  }

  if (code === 101 || code === 69) {
    let from = at + 1;
    const sign = text.charCodeAt(from);
    if (sign === 45 || sign === 43) from += 1;
    if (isDigit(text.charCodeAt(from))) {
      let exponent = 0;
      for (at = from; isDigit((code = text.charCodeAt(at))); at += 1) {
        exponent = Math.min(exponent * 10 + (code - ZERO), 308);
      }
      for (; exponent > 0; exponent -= 1) {
        if (sign === 45) decimal *= 10;
        else decimal /= 10;
      }
    }
  }
  strtodEnd = at;
  return (negative ? -value : value) / decimal;
}

/** A decimal point, whatever the locale. */
export const asciiStrtod = (text: string): number => strtod(text, false);

/** A decimal point or comma. */
export const permissiveStrtod = (text: string): number => strtod(text, true);

/** `atoi()`: 0 if there is no number. */
export function atoi(text: string): number {
  let at = 0;
  let code = text.charCodeAt(at);
  while (isSpace(code)) code = text.charCodeAt((at += 1));
  const negative = code === 45;
  if (negative || code === 43) code = text.charCodeAt((at += 1));
  let value = 0;
  for (; isDigit(code); code = text.charCodeAt((at += 1))) value = value * 10 + (code - ZERO);
  // A long that does not fit stays at its limit and is then cut down to an int.
  if (value >= 9223372036854775807) return negative ? 0 : -1;
  return (negative ? -value : value) | 0;
}

/** `strtoul(text, NULL, 16)`, as uint32. */
export function parseHex(text: string): number {
  let at = 0;
  let code = text.charCodeAt(at);
  while (isSpace(code)) code = text.charCodeAt((at += 1));
  const negative = code === 45;
  if (negative || code === 43) code = text.charCodeAt((at += 1));
  if (
    code === ZERO &&
    (text.charCodeAt(at + 1) | 32) === 120 &&
    hexDigit(text.charCodeAt(at + 2)) >= 0
  ) {
    at += 2;
  }
  let value = 0;
  let digits = 0;
  for (let digit; (digit = hexDigit(text.charCodeAt(at))) >= 0; at += 1) {
    if (digits || digit) digits += 1;
    value = ((value << 4) | digit) >>> 0;
  }
  if (digits > 16) return 0xffffffff;
  return negative ? -value >>> 0 : value;
}

function hexDigit(code: number): number {
  if (isDigit(code)) return code - ZERO;
  const lower = code | 32;
  return lower >= 97 && lower <= 102 ? lower - 87 : -1;
}

/** The numbers of the last scanInts(), as many as it returned. What is beyond is left over. */
export const scanned: number[] = [0, 0, 0, 0, 0, 0];

/**
 * `sscanf()` with a "%d" before, between and after the given separators. A blank among them
 * stands for any white space, none included. Returns how many numbers it found.
 */
export function scanInts(text: string, separators: string): number {
  let at = 0;
  for (let count = 0; ; count += 1) {
    while (isSpace(text.charCodeAt(at))) at += 1;
    let code = text.charCodeAt(at);
    const negative = code === 45;
    if (negative || code === 43) code = text.charCodeAt((at += 1));
    if (!isDigit(code)) return count;
    let value = 0;
    for (; isDigit(code); code = text.charCodeAt((at += 1))) value = value * 10 + (code - ZERO);
    scanned[count] = (negative ? -value : value) | 0;
    if (count === separators.length) return count + 1;
    const separator = separators.charCodeAt(count);
    if (separator !== 32) {
      if (code !== separator) return count + 1;
      at += 1;
    }
  }
}

// AI-generated (Claude)
// Text without regard to case: port of bindings/text-fold.cpp, and of fold_case() in
// shim/include/ssrf-qstring.h. Not toLowerCase(), whose tables differ between engines and
// which folds some characters into two.

/**
 * The small letter of a capital, for the alphabets a dive log is likely to be written in:
 * Latin with its accents, Greek and Cyrillic. All of them are one UTF-16 unit long.
 */
export function foldCase(c: number): number {
  if (c < 0x80) return c >= 0x41 && c <= 0x5a ? c + 32 : c;
  // Latin-1
  if (c >= 0xc0 && c <= 0xde && c !== 0xd7) return c + 32;
  if (c === 0x178) return 0xff;
  // Latin Extended-A: pairs, whose capital is even, or odd in two stretches.
  if ((c >= 0x139 && c <= 0x148) || (c >= 0x179 && c <= 0x17e)) return c & 1 ? c + 1 : c;
  if (c >= 0x100 && c <= 0x177 && c !== 0x130 && c !== 0x131 && c !== 0x138 && c !== 0x149) {
    return c | 1;
  }
  // Greek: the accented vowels stand apart, and a sigma that ends a word is still one.
  switch (c) {
    case 0x386:
      return 0x3ac;
    case 0x388:
    case 0x389:
    case 0x38a:
      return c + 0x25;
    case 0x38c:
      return 0x3cc;
    case 0x38e:
    case 0x38f:
      return c + 0x3f;
    case 0x3c2:
      return 0x3c3;
  }
  if (c >= 0x391 && c <= 0x3ab) return c + 32;
  // Cyrillic
  if (c >= 0x410 && c <= 0x42f) return c + 32;
  if (c >= 0x400 && c <= 0x40f) return c + 80;
  if ((c >= 0x48a && c <= 0x4bf) || (c >= 0x4d0 && c <= 0x52f)) return c | 1;
  return c;
}

export function foldText(text: string): string {
  let folded = '';
  for (let i = 0; i < text.length; i += 1) {
    folded += String.fromCharCode(foldCase(text.charCodeAt(i)));
  }
  return folded;
}

export function containsIgnoringCase(haystack: string, needle: string): boolean {
  return needle === '' || foldText(haystack).includes(foldText(needle));
}

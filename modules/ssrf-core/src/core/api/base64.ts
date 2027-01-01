// AI-generated (Claude)
// Port of bindings/base64.cpp. Not base64-js, which takes padding for granted and does not
// say what it refuses.

/** Decodes standard base64. Whitespace and padding count for nothing wherever they are. */
export function base64Decode(text: string): Uint8Array {
  const out = new Uint8Array(Math.floor((text.length * 3) / 4));
  let length = 0;
  let value = 0;
  let bits = -8;
  for (let i = 0; i < text.length; i += 1) {
    const digit = digitOf(text.charCodeAt(i));
    if (digit === SKIPPED) continue;
    if (digit < 0) throw new Error('invalid base64 input');
    value = ((value << 6) | digit) & 0xffffff;
    bits += 6;
    if (bits >= 0) {
      out[length] = value >> bits;
      length += 1;
      bits -= 8;
    }
  }
  return out.subarray(0, length);
}

const SKIPPED = -2;

function digitOf(code: number): number {
  if (code >= 65 && code <= 90) return code - 65;
  if (code >= 97 && code <= 122) return code - 71;
  if (code >= 48 && code <= 57) return code + 4;
  if (code === 43) return 62;
  if (code === 47) return 63;
  // '=' and what isspace() takes for space.
  return code === 61 || code === 32 || (code >= 9 && code <= 13) ? SKIPPED : -1;
}

// AI-generated (Claude)
// Base64 as key files have it: broken into lines, and sometimes without its padding.
// base64-js wants it whole, and reads what is no base64 without a word.

import { fromByteArray, toByteArray } from 'base64-js';

export const encodeBase64: (bytes: Uint8Array) => string = fromByteArray;

/** Decodes base64, ignoring whitespace. Throws on anything else. */
export function decodeBase64(text: string): Uint8Array {
  const clean = text.replace(/\s+/g, '').replace(/=+$/, '');
  if (!/^[A-Za-z0-9+/]*$/.test(clean) || clean.length % 4 === 1) {
    throw new Error('Not valid base64.');
  }
  return toByteArray(clean.padEnd(Math.ceil(clean.length / 4) * 4, '='));
}

// AI-generated (Claude)

/** 32-bit FNV-1a: a short, stable fingerprint of a text, where a clash costs little. */
export function fnv1a32(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export function hex32(value: number): string {
  return value.toString(16).padStart(8, '0');
}

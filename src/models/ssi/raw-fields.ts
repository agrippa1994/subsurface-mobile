// AI-generated (Claude)
// SSI's JSON as it comes: numbers, numeric strings and 0/1 flags used interchangeably.
export type Json = Record<string, unknown>;

// --- Tolerant reading ------------------------------------------------------

export function asObject(value: unknown): Json {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Json)
    : {};
}

/** A number from a number or a numeric string. Null for anything else. */
export function num(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

/** As `num`, for fields where SSI's 0 means nothing was recorded. */
export function positive(value: unknown): number | null {
  const parsed = num(value);
  return parsed !== null && parsed > 0 ? parsed : null;
}

export function str(value: unknown): string {
  if (typeof value === 'string') {
    return value.trim();
  }
  return typeof value === 'number' && Number.isFinite(value) ? String(value) : '';
}

export function flag(value: unknown): boolean {
  return value === true || value === 1 || value === '1' || value === 'true';
}

/** An array, or the JSON text of one, which is how SSI nests its datasets. */
export function list(value: unknown): unknown[] {
  if (Array.isArray(value)) {
    return value;
  }
  if (typeof value === 'string' && value.trim().startsWith('[')) {
    try {
      const parsed: unknown = JSON.parse(value);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

// --- Metric, or imperial converted ------------------------------------------

export function fromImperial(metric: unknown, imperial: unknown, factor: number): number | null {
  const direct = positive(metric);
  if (direct !== null) {
    return direct;
  }
  const converted = positive(imperial);
  return converted === null ? null : converted * factor;
}

/**
 * Celsius, where 0 is ambiguous: SSI uses it for "not recorded" too. A Fahrenheit
 * reading tells them apart - a real 0 C arrives with 32 F beside it, an empty field
 * with 0 F or nothing.
 */
export function celsius(c: unknown, f: unknown): number | null {
  const metric = num(c);
  if (metric !== null && metric !== 0) {
    return metric;
  }
  const imperial = positive(f);
  return imperial === null ? null : ((imperial - 32) * 5) / 9;
}

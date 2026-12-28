// AI-generated (Claude)
// Preferences declared once: a name, a default and how to read it out of a file.
//
// The type, the defaults and the reader all come from the one declaration, so a setting
// cannot be in one and missing from another. Reading is lenient, a setting at a time: what
// is missing, of the wrong type or out of range is the default, so an older or hand-edited
// file never blocks a launch or resets the rest.

export type Field<T> = { readonly fallback: T; read(raw: unknown): T };
export type Fields = Record<string, Field<unknown>>;
/** The settings a set of fields declares. */
export type ValuesOf<F> = { -readonly [K in keyof F]: F[K] extends Field<infer T> ? T : never };

export function field<T>(fallback: T, read: (raw: unknown) => T): Field<T> {
  return { fallback, read };
}

/** Anything that is not a boolean is the default, never a truthiness test. */
export function flag(fallback: boolean): Field<boolean> {
  return field(fallback, (raw) => (typeof raw === 'boolean' ? raw : fallback));
}

/** A whole number. One outside the range is the default, not the nearest that would do. */
export function whole<T extends number | null = number>(
  fallback: T | number,
  min = -Infinity,
  max = Infinity,
): Field<T | number> {
  return field<T | number>(fallback, (raw) =>
    typeof raw === 'number' && Number.isFinite(raw) && raw >= min && raw <= max
      ? Math.round(raw)
      : fallback,
  );
}

/** A line of text. A blank one is the default. */
export function text(fallback: string): Field<string> {
  return field(fallback, (raw) => (typeof raw === 'string' && raw.trim() !== '' ? raw : fallback));
}

/** Settings that belong together, as one of others. */
export function group<F extends Fields>(fields: F): Field<ValuesOf<F>> {
  return field(defaultsOf(fields), (raw) => readFields(fields, raw));
}

function mapFields<F extends Fields>(
  fields: F,
  value: (field: Field<unknown>, key: string) => unknown,
): ValuesOf<F> {
  return Object.fromEntries(
    Object.entries(fields).map(([key, declared]) => [key, value(declared, key)]),
  ) as ValuesOf<F>;
}

export function defaultsOf<F extends Fields>(fields: F): ValuesOf<F> {
  return mapFields(fields, ({ fallback }) => fallback);
}

export function readFields<F extends Fields>(fields: F, raw: unknown): ValuesOf<F> {
  const source = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  return mapFields(fields, (declared, key) => declared.read(source[key]));
}

/** The settings in a file of their own. One that is not JSON is as good as none. */
export function readJson<F extends Fields>(fields: F, json: string): ValuesOf<F> {
  try {
    return readFields(fields, JSON.parse(json));
  } catch {
    return defaultsOf(fields);
  }
}

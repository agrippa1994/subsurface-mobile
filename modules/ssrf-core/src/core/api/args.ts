// AI-generated (Claude)
// Port of bindings/args.cpp: reading a method's JSON arguments, and finding what they name in
// the logbook. Everything here throws a CoreError (see fail) when the argument does not hold
// up, with the text the app knows.

import { toByteArray } from 'base64-js';

import { compDives } from '../divelist';
import { getByUuid } from '../divesitetable';
import { fail } from '../errors';
import { coreFiles } from '../host';
import { state, type Dive, type DiveSite } from '../model';
import { lround } from '../numeric';

/** A JSON object, as it came over the boundary. */
export type Args = Record<string, unknown>;

const INT_MIN = -2147483648;
export const INT_MAX = 2147483647;
const UINT32_MAX = 4294967295;
const END_OF_9999 = 253402300799;

export const isObject = (value: unknown): value is Args =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Whether the argument is there at all, be it null. */
export const has = (args: Args, key: string): boolean =>
  isObject(args) && Object.prototype.hasOwnProperty.call(args, key);

/** The argument, undefined when it is absent or null. */
const given = (args: Args, key: string): unknown =>
  (has(args, key) ? args[key] : undefined) ?? undefined;

function wholeNumber(args: Args, key: string, min: number, max: number): number | undefined {
  const value = given(args, key);
  if (value === undefined) return undefined;
  if (typeof value !== 'number') fail(`argument '${key}' must be a number`);
  if (!Number.isFinite(value) || value < min || value > max) {
    fail(`argument '${key}' must be between ${min} and ${max}`);
  }
  return lround(value);
}

/** The argument, or `fallback` when it is absent or null. */
export function getString(args: Args, key: string, fallback = ''): string {
  const value = given(args, key) ?? fallback;
  return typeof value === 'string' ? value : fail(`argument '${key}' must be a string`);
}

export function getBool(args: Args, key: string, fallback = false): boolean {
  const value = given(args, key) ?? fallback;
  return typeof value === 'boolean' ? value : fail(`argument '${key}' must be a boolean`);
}

/** Refused outside of `min` to `max`, and never cut to size. A fraction is rounded. */
export function getInt(
  args: Args,
  key: string,
  fallback: number,
  min = INT_MIN,
  max = INT_MAX,
): number {
  return wholeNumber(args, key, min, max) ?? fallback;
}

/** Seconds since 1970. 0 when it is absent or null. */
export function getWhen(args: Args, key: string): number {
  return wholeNumber(args, key, 0, END_OF_9999) ?? 0;
}

/** What the core names a site by. 0 names none. */
export function getUuid(args: Args, key: string): number {
  return wholeNumber(args, key, 0, UINT32_MAX) ?? 0;
}

/** The argument, which has to be there, and has to have something in it. */
export function requireString(args: Args, key: string): string {
  return getString(args, key) || fail(`missing required argument '${key}'`);
}

export function requireInt(args: Args, key: string, min = INT_MIN, max = INT_MAX): number {
  return wholeNumber(args, key, min, max) ?? fail(`missing required numeric argument '${key}'`);
}

export function requireArray(args: Args, key: string): unknown[] {
  const value = given(args, key);
  if (!Array.isArray(value) || value.length === 0) {
    fail(`argument '${key}' must be a non-empty array`);
  }
  return value;
}

/** For a string deep in an argument, where the name of the argument would not help. */
export function asString(value: unknown): string {
  return typeof value === 'string' ? value : fail(`type must be string, but is ${typeName(value)}`);
}

function typeName(value: unknown): string {
  if (value === null || value === undefined) return 'null';
  return Array.isArray(value) ? 'array' : typeof value;
}

export function readFile(path: string): Uint8Array {
  try {
    return coreFiles().read(path);
  } catch {
    return fail('cannot open ' + path);
  }
}

export function writeFile(path: string, contents: Uint8Array | string): void {
  try {
    coreFiles().write(path, contents);
  } catch {
    fail('cannot write ' + path);
  }
}

/**
 * What either `path` or `base64` gives, the latter being how an ArrayBuffer crosses the
 * boundary, and a name for it in messages.
 */
export function readSource(args: Args): { bytes: Uint8Array; name: string } {
  const path = getString(args, 'path');
  if (path) return { bytes: readFile(path), name: path };
  const base64 = given(args, 'base64');
  if (typeof base64 !== 'string') fail("expected either 'path' or 'base64'");
  let bytes: Uint8Array;
  try {
    bytes = toByteArray(base64);
  } catch {
    fail('invalid base64 input');
  }
  return { bytes, name: '<buffer>' };
}

// Ids are of this process and are given out anew on every load, so a screen that holds a
// stale one is normal and gets an error.
function findDive(id: number): Dive {
  return state.log.dives.find((d) => d.id === id) ?? fail(`no dive with id ${id}`);
}

/** The dive `id` names. */
export const requireDive = (args: Args): Dive => findDive(requireInt(args, 'id'));

/**
 * The dives `diveIds` names, in the order of the dive table (oldest first). Resolved in full
 * before the caller changes anything.
 */
export function requireDives(args: Args): Dive[] {
  const dives = new Set<Dive>();
  for (const id of requireArray(args, 'diveIds')) {
    if (typeof id !== 'number' || !Number.isInteger(id)) fail("'diveIds' must hold integers");
    dives.add(findDive(id));
  }
  return [...dives].sort(compDives);
}

/** The site the argument names. Null if it names none, being absent, null or 0. */
export function getSite(args: Args, key: string): DiveSite | null {
  const uuid = getUuid(args, key);
  if (!uuid) return null;
  return getByUuid(state.log.sites, uuid) ?? fail(`no dive site with uuid ${uuid}`);
}

export function requireSite(args: Args, key: string): DiveSite {
  return getSite(args, key) ?? fail(`missing required argument '${key}'`);
}

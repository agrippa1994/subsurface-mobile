// AI-generated (Claude)
// Port of core/membuffer.cpp and of the format.h and string-format.h shims: how numbers and
// texts are written. What appends to a buffer in C++ returns a string here.

import { prefs } from './prefs';
import { hasLocation, ZERO_C_IN_MKELVIN, type Location } from './units';
import { formatDate, formatTime, utcMkdate } from './time';

/** "%02u" */
export const pad2 = (value: number): string => (value < 10 ? `0${value}` : String(value));

/** "%08x" */
export const hex8 = (value: number): string => (value >>> 0).toString(16).padStart(8, '0');

/** "%.1f" and its like. JavaScript rounds a tie up where C rounds it to even. */
export function formatFixed(value: number, decimals: number): string {
  const sign = value < 0 || Object.is(value, -0) ? '-' : '';
  const size = Math.abs(value);
  // A tie is exactly a half of the last decimal, so an odd multiple of 2^-(decimals + 1).
  const halves = size * 2 ** (decimals + 1);
  if (Number.isInteger(halves) && halves % 2 === 1 && halves < 2 ** 40) {
    const below = Math.floor((halves * 5 ** decimals) / 2);
    const even = below % 2 === 0 ? below : below + 1;
    return sign + (even / 10 ** decimals).toFixed(decimals);
  }
  return sign + size.toFixed(decimals);
}

/** put_milli(): thousandths as a decimal number, without more zeros at its end than one. */
export function putMilli(pre: string, value: number, post: string): string {
  const size = value < 0 ? -value : value;
  const rest = size % 1000;
  const whole = (size - rest) / 1000;
  const sign = value < 0 ? '-' : '';
  let decimals: string;
  if (rest % 100 === 0) decimals = String(rest / 100);
  else if (rest % 10 === 0) decimals = pad2(rest / 10);
  else decimals = rest < 100 ? `0${pad2(rest)}` : String(rest);
  return `${pre}${sign}${whole}.${decimals}${post}`;
}

/** mK */
export const putTemperature = (mkelvin: number, pre: string, post: string): string =>
  mkelvin ? putMilli(pre, mkelvin - ZERO_C_IN_MKELVIN, post) : '';

/** mm */
export const putDepth = (mm: number, pre: string, post: string): string =>
  mm ? putMilli(pre, mm, post) : '';

/** mbar */
export const putPressure = (mbar: number, pre: string, post: string): string =>
  mbar ? putMilli(pre, mbar, post) : '';

/** "%u:%02u". A negative number comes out as the unsigned one of the same bits. */
export function minutesAndSeconds(seconds: number): string {
  const unsigned = seconds >>> 0;
  const rest = unsigned % 60;
  return `${(unsigned - rest) / 60}:${pad2(rest)}`;
}

/** s */
export const putDuration = (seconds: number, pre: string, post: string): string =>
  seconds ? pre + minutesAndSeconds(seconds) + post : '';

/** g per 10 l */
export const putSalinity = (salinity: number, pre: string, post: string): string =>
  salinity ? pre + Math.trunc(salinity / 10) + post : '';

function degrees(udeg: number): string {
  const size = Math.abs(udeg);
  const rest = size % 1000000;
  return `${udeg < 0 ? '-' : ''}${(size - rest) / 1000000}.${String(rest).padStart(6, '0')}`;
}

export const putLocation = (location: Location, pre: string, post: string): string =>
  hasLocation(location) ? `${pre}${degrees(location.lat)} ${degrees(location.lon)}${post}` : '';

function escapeOf(code: number, isAttribute: boolean, isHtml: boolean): string | undefined {
  // XML has no way to write these, so they are lost.
  if (code < 32 && code !== 9 && code !== 10 && code !== 13) return '?';
  switch (code) {
    case 60:
      return '&lt;';
    case 62:
      return '&gt;';
    case 38:
      return '&amp;';
    case 39:
      return isAttribute ? '&apos;' : undefined;
    case 34:
      return isAttribute ? '&quot;' : undefined;
    case 10:
      return isHtml ? '<br>' : undefined;
    default:
      return undefined;
  }
}

/** put_quoted(): a text as it goes into XML. */
export function quoted(text: string, isAttribute: boolean, isHtml = false): string {
  let out = '';
  let from = 0;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code > 62) continue;
    const escape = escapeOf(code, isAttribute, isHtml);
    if (escape === undefined) continue;
    out += text.slice(from, i) + escape;
    from = i + 1;
  }
  return from === 0 ? text : out + text.slice(from);
}

function traditional(udeg: number, positive: string, negative: string): string {
  const size = Math.abs(udeg);
  const minutes = (size % 1000000) * 60;
  const seconds = ((minutes % 1000000) * 60) / 1000000;
  const whole = pad2(Math.trunc(minutes / 1000000));
  return (
    `${Math.trunc(size / 1000000)}°${whole}'` +
    `${formatFixed(seconds, 3).padStart(6, '0')}"${udeg >= 0 ? positive : negative}`
  );
}

/** printGPSCoordsC(): the coordinates as the user prefers them, nothing for no location. */
export function printGpsCoords(location: Location): string {
  if (!hasLocation(location)) return '';
  const { lat, lon } = location;
  if (prefs.coordinatesTraditional) {
    return `${traditional(lat, 'N', 'S')} ${traditional(lon, 'E', 'W')}`;
  }
  return `${formatFixed(lat / 1000000.0, 6)} ${formatFixed(lon / 1000000.0, 6)}`;
}

/** get_dive_date_c_string(): "YYYY-MM-DD HH:MM" */
export function getDiveDateString(when: number): string {
  // Unlike utcMkdate(), this has a date for 0.
  if (!when) return '1970-01-01 00:00';
  const tm = utcMkdate(when);
  return `${formatDate(tm)} ${formatTime(tm).slice(0, 5)}`;
}

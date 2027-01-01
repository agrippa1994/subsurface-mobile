// AI-generated (Claude)
// Port of core/time.cpp. A timestamp is in seconds since 1970 of the local time where the dive
// was, taken as UTC. 0 means "no date". Good for 1904 to 2099.

import { idiv } from './numeric';
import { scanInts, scanned } from './strtod';

const SEC_PER_DAY = 24 * 60 * 60;
/** From 1900 to 1970. */
const EPOCH_OFFSET = 25567 * SEC_PER_DAY;

/** `struct tm`, but with the full year. */
export type Tm = {
  year: number;
  /** 0 to 11 */
  mon: number;
  mday: number;
  hour: number;
  min: number;
  sec: number;
  /** 0 is Sunday. */
  wday: number;
};

export const emptyTm = (): Tm => ({ year: 0, mon: 0, mday: 0, hour: 0, min: 0, sec: 0, wday: 0 });

const MDAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const MDAYS_LEAP = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const DAYS_BEFORE_MONTH = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];

export function utcMkdate(timestamp: number): Tm {
  const tm = emptyTm();
  if (!timestamp) return tm;

  const since1900 = timestamp + EPOCH_OFFSET;
  tm.sec = since1900 % 60;
  let value = idiv(since1900, 60);
  tm.min = value % 60;
  value = idiv(value, 60);
  tm.hour = value % 24;
  value = idiv(value, 24);
  // 1900-01-01 was a Monday.
  tm.wday = (value + 1) % 7;

  // Days since 1904, a leap year.
  value -= 365 * 4;
  const cycle = 365 * 4 + 1;
  tm.year = 1904 + idiv(value, cycle) * 4;
  value %= cycle;
  let mdays = MDAYS_LEAP;
  if (value > 365) {
    value -= 366;
    tm.year += 1 + idiv(value, 365);
    value %= 365;
    mdays = MDAYS;
  }
  while (tm.mon < 12 && value >= mdays[tm.mon]) {
    value -= mdays[tm.mon];
    tm.mon += 1;
  }
  tm.mday = value + 1;
  return tm;
}

/** 0 for what is no date. Takes a year of two digits too. */
export function utcMktime(tm: Readonly<Tm>): number {
  let year = tm.year;
  if (year < 50) year += 100;
  else if (year >= 1900) year -= 1900;
  // The C++ has 129 here, and so no dives after 2029. The rest of it is good up to 2099.
  if (year < 0 || year > 199) return 0;
  if (tm.mon < 0 || tm.mon > 11) return 0;
  if (tm.hour < 0 || tm.min < 0 || tm.sec < 0) return 0;

  const beforeLeapDay = tm.mon < 2 || (year !== 0 && year % 4 !== 0);
  const days =
    year * 365 + idiv(year - 1, 4) + DAYS_BEFORE_MONTH[tm.mon] + tm.mday - (beforeLeapDay ? 1 : 0);
  return days * SEC_PER_DAY + tm.hour * 60 * 60 + tm.min * 60 + tm.sec - EPOCH_OFFSET;
}

export const utcYear = (timestamp: number): number => utcMkdate(timestamp).year;
/** 0 is Sunday. */
export const utcWeekday = (timestamp: number): number => utcMkdate(timestamp).wday;
/** 0 to 11 */
export const utcMonth = (timestamp: number): number => utcMkdate(timestamp).mon;

/** "YYYY-MM-DD hh:mm:ss" or a plain number of seconds. 0 for anything else. */
export function parseDatetime(text: string): number {
  if (scanInts(text, '-- ::') !== 6) {
    return /^\s*\+?\d+$/.test(text) ? Number(text) : 0;
  }
  const [year, mon, mday, hour, min, sec] = scanned;
  return utcMktime({ year, mon: mon - 1, mday, hour, min, sec, wday: 0 });
}

const two = (value: number): string => (value < 10 ? `0${value}` : String(value));
const four = (value: number): string => String(value).padStart(4, '0');

export const formatDate = (tm: Readonly<Tm>): string =>
  `${four(tm.year)}-${two(tm.mon + 1)}-${two(tm.mday)}`;
export const formatTime = (tm: Readonly<Tm>): string =>
  `${two(tm.hour)}:${two(tm.min)}:${two(tm.sec)}`;

/** "YYYY-MM-DD hh:mm:ss", nothing for no date. */
export function formatDatetime(timestamp: number): string {
  if (!timestamp) return '';
  const tm = utcMkdate(timestamp);
  return `${formatDate(tm)} ${formatTime(tm)}`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const monthname = (mon: number): string => MONTHS[mon];

/** s east of UTC, of this device and now. */
export const gettimezoneoffset = (): number => -new Date().getTimezoneOffset() * 60;

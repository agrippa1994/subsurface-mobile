// AI-generated (Claude)
// The two kinds of time in the app, and the one way from each to the other.
//
// A `when` is the core's: the clock on the wall where the dive was, in seconds, written as
// if it were UTC. Desktop Subsurface shows it as it is, whatever zone it is in, and so does
// this app (date-format.ts). Most dives come without a zone.
//
// An instant is a real moment, in milliseconds: what `Date.now()` gives, and what the system
// takes for a photo search, a workout or a countdown.
//
// The zone's offset is that of the moment converted, never that of now: a dive of October
// read in November is on the other side of the clock change.

import type { DiveComputer } from './index';

/** No zone is further from UTC than this. */
const MAX_ZONE_SEC = 14 * 3600;

/**
 * The zone a dive computer noted for its dive, in seconds east of UTC. Null if it noted none,
 * for which the core has a number out of range (TIMEZONE_OFFSET_INVALID, core/divecomputer.h).
 */
export function zoneOf(dc: Pick<DiveComputer, 'timezoneOffset'> | undefined): number | null {
  return dc && Math.abs(dc.timezoneOffset) <= MAX_ZONE_SEC ? dc.timezoneOffset : null;
}

/**
 * The instant a wall clock showed `when`. Without a zone it is taken to have hung where the
 * phone is, as the phone's zone was on that date: right for the diver's home waters and for
 * the dive just done, and the best there is without a zone in the log.
 */
export function instantOf(when: number, zoneSec: number | null = null): number {
  if (zoneSec !== null) {
    return (when - zoneSec) * 1000;
  }
  const wall = new Date(when * 1000);
  return new Date(
    wall.getUTCFullYear(),
    wall.getUTCMonth(),
    wall.getUTCDate(),
    wall.getUTCHours(),
    wall.getUTCMinutes(),
    wall.getUTCSeconds(),
  ).getTime();
}

/** What a wall clock shows at an instant, where the phone is. */
export function wallClockOf(ms: number): number {
  return Math.floor(ms / 1000) - new Date(ms).getTimezoneOffset() * 60;
}

/** Now, as the core would store it. To the minute, as nobody logs the seconds of a start. */
export function nowWhen(): number {
  return Math.floor(wallClockOf(Date.now()) / 60) * 60;
}

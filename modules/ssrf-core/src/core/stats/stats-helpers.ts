// AI-generated (Claude)
// The labels of the statistics: port of shim/stats-helpers.cpp, with the month names of
// shim/gettext.cpp. Units are the desktop's symbols.

import type { DiveTrip } from '../model';
import { LengthUnit, prefs, TemperatureUnit, VolumeUnit, WeightUnit } from '../prefs';
import { utcMkdate } from '../time';
import { date as tripDate, isSingleDay } from '../trip';

const ENGLISH_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

let localMonths: readonly string[] = [];

/** The short month names of the device's region, January first. An empty one stays English. */
export function setMonthNames(names: readonly string[]): void {
  localMonths = names.slice();
}

/** `monthname()` of core/time.cpp. 0 is January. */
export function monthName(month: number): string {
  return localMonths[month] || ENGLISH_MONTHS[month];
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** 0 is Sunday. */
export const formatDayOfWeek = (day: number): string => WEEKDAYS[day] ?? WEEKDAYS[0];

/** "Elba, Mar 2021", or "Elba, 9 Mar 2021" for a trip of one day. */
export function formatTripTitle(trip: DiveTrip): string {
  const first = utcMkdate(tripDate(trip));
  let date = `${monthName(first.mon)} ${first.year}`;
  if (isSingleDay(trip)) date = `${first.mday} ${date}`;
  return trip.location ? `${trip.location}, ${date}` : date;
}

export const getDepthUnit = (metric = prefs.units.length === LengthUnit.METERS): string =>
  metric ? 'm' : 'ft';

export const getWeightUnit = (metric = prefs.units.weight === WeightUnit.KG): string =>
  metric ? 'kg' : 'lbs';

export const getTempUnit = (
  metric = prefs.units.temperature === TemperatureUnit.CELSIUS,
): string => (metric ? '°C' : '°F');

export const getVolumeUnit = (metric = prefs.units.volume === VolumeUnit.LITER): string =>
  metric ? 'ℓ' : 'cuft';

// AI-generated (Claude)
// How long something took, or will take, in words. All of these take seconds.

import { decimals, t } from '@/i18n';

const pad = (value: number) => String(value).padStart(2, '0');

/** Rounded to whole minutes before it is split, so that nothing takes "1 h 60 min". */
function hoursMinutes(seconds: number): { hours: number; minutes: number } {
  const total = Math.max(0, Math.round(seconds / 60));
  return { hours: Math.floor(total / 60), minutes: total % 60 };
}

/** "42:15", "1:05:30": a dive, or a moment in it, to the second as the desktop app has it. */
export function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const rest = pad(total % 60);
  return hours > 0 ? `${hours}:${pad(minutes)}:${rest}` : `${minutes}:${rest}`;
}

/** "75 min", however many there are: stops, ascents and gaps are counted in minutes. */
export function formatMinutes(seconds: number): string {
  return t('common.minutesShort', { minutes: Math.round(seconds / 60) });
}

/** "47 min", "1 h 12 min", "1 h": the way a dive, or all of them, is talked about. */
export function formatHoursMinutes(seconds: number): string {
  const { hours, minutes } = hoursMinutes(seconds);
  if (hours === 0) {
    return t('common.minutesShort', { minutes });
  }
  return minutes === 0
    ? t('common.hoursShort', { hours })
    : t('common.hoursMinutesShort', { hours, minutes });
}

/** "1:05" for an hour and five minutes. */
export function formatHoursClock(seconds: number): string {
  const { hours, minutes } = hoursMinutes(seconds);
  return `${hours}:${pad(minutes)}`;
}

/** Hours to a precision that means something at the size: "7.5 h" below ten, "184 h" above. */
export function formatHours(seconds: number): string {
  const hours = Math.max(0, seconds / 3600);
  const shown = hours < 10 ? Math.round(hours * 10) / 10 : Math.round(hours);
  return t('common.hoursShort', { hours: decimals(shown) });
}

/** "45 min", "2 h 05 min", "1 d 7 h": a wait, as it counts down. */
export function formatWait(seconds: number): string {
  const { hours, minutes } = hoursMinutes(seconds);
  if (hours === 0) {
    return t('common.minutesShort', { minutes });
  }
  return hours < 24
    ? t('common.hoursMinutesShort', { hours, minutes: pad(minutes) })
    : t('common.daysHoursShort', { days: Math.floor(hours / 24), hours: hours % 24 });
}

/** "42 minutes" rather than "42:15", which a screen reader reads as a time of day. */
export function spokenDuration(seconds: number): string {
  const { hours, minutes } = hoursMinutes(seconds);
  const minuteText = t('common.minutes', { count: minutes });
  if (hours === 0) {
    return minuteText;
  }
  const hourText = t('common.hours', { count: hours });
  return minutes === 0 ? hourText : `${hourText} ${minuteText}`;
}

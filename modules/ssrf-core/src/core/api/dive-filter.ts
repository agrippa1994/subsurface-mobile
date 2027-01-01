// AI-generated (Claude)
// Which dives a caller means: `StatsFilter` in src/types/statistics.ts. The list of dives, the
// statistics and the charts all ask here, so that they mean the same ones. Port of
// bindings/dive-filter.cpp.

import { isPlanned } from '../dive';
import type { Dive } from '../model';
import { getBool, getInt, getString, getUuid, getWhen } from './args';
import { containsIgnoringCase } from './text-fold';

type Args = Record<string, unknown>;

/** Now, on the wall clock dives are stored in. */
function nowOnTheWallClock(): number {
  const now = Date.now();
  return Math.floor(now / 1000) - new Date(now).getTimezoneOffset() * 60;
}

/** Less calendar months: the day of the month stays, or becomes the last of a shorter month. */
function monthsBefore(months: number, when: number): number {
  const date = new Date(when * 1000);
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth() - months;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const midnight = Date.UTC(year, month, Math.min(date.getUTCDate(), lastDay)) / 1000;
  return midnight + (when % 86400);
}

/** The start of the last 1, 3, 6 or 12 months (`recentMonths`), 0 without such a period. */
function recentPeriodStart(filter: Args): number {
  const months = getInt(filter, 'recentMonths', 0, 0, 1200);
  return months ? monthsBefore(months, getWhen(filter, 'nowWhen') || nowOnTheWallClock()) : 0;
}

export class DiveFilter {
  private readonly from: number;
  private readonly to: number;
  private readonly recentStart: number;
  private readonly site: number;
  private readonly trip: number;
  private readonly minDepth: number;
  private readonly maxDepth: number;
  private readonly tag: string;
  private readonly buddy: string;
  private readonly includeInvalid: boolean;
  private readonly excludePlanned: boolean;

  /** From the argument `filter`. Without one, every dive that is not flagged invalid. */
  constructor(args: Args) {
    const given = args.filter;
    const filter: Args =
      typeof given === 'object' && given !== null && !Array.isArray(given) ? (given as Args) : {};
    this.from = getWhen(filter, 'fromWhen');
    this.to = getWhen(filter, 'toWhen');
    this.recentStart = recentPeriodStart(filter);
    this.site = getUuid(filter, 'siteUuid');
    this.trip = getInt(filter, 'tripId', 0);
    this.minDepth = getInt(filter, 'minDepthMm', 0);
    this.maxDepth = getInt(filter, 'maxDepthMm', 0);
    this.tag = getString(filter, 'tag');
    this.buddy = getString(filter, 'buddy');
    this.includeInvalid = getBool(filter, 'includeInvalid', false);
    this.excludePlanned = getBool(filter, 'excludePlanned', false);
  }

  matches(d: Dive): boolean {
    if (d.invalid && !this.includeInvalid) return false;
    if (this.from && d.when < this.from) return false;
    if (this.to && d.when > this.to) return false;
    // Strictly after the start, as in the desktop's summary of recent dives.
    if (this.recentStart && d.when <= this.recentStart) return false;
    if (this.site && d.diveSite?.uuid !== this.site) return false;
    if (this.trip && d.divetrip?.id !== this.trip) return false;
    if (this.minDepth && d.maxdepth < this.minDepth) return false;
    if (this.maxDepth && d.maxdepth > this.maxDepth) return false;
    if (this.excludePlanned && isPlanned(d)) return false;
    if (
      !containsIgnoringCase(d.buddy, this.buddy) &&
      !containsIgnoringCase(d.diveguide, this.buddy)
    ) {
      return false;
    }
    return this.tag === '' || d.tags.some((tag) => containsIgnoringCase(tag, this.tag));
  }

  /** The start of the recent period asked for, 0 without one. */
  periodStart(): number {
    return this.recentStart;
  }
}

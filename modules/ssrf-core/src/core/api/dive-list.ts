// AI-generated (Claude)
// Port of bindings/dive-list.cpp: listing the dives of the logbook, reading one, deleting one.

import type { DeleteDiveResult, Dive as DiveJson, DiveSummary } from '../../SsrfCore.types';
import { deleteSingleDive } from '../divelog';
import { state } from '../model';
import { has, requireDive, type Args } from './args';
import { DiveFilter } from './dive-filter';
import type { EditStep } from './edit-step';
import { diveSummaryToJson, diveToJson } from './marshal';

/** All of them, or those a `filter` matches. */
export function listDives(args: Args): DiveSummary[] {
  const { dives } = state.log;
  if (!has(args, 'filter')) return dives.map(diveSummaryToJson);
  const filter = new DiveFilter(args);
  return dives.filter((d) => filter.matches(d)).map(diveSummaryToJson);
}

export const getDive = (args: Args): DiveJson => diveToJson(requireDive(args));

/** The dive's trip goes with it if it was the last of it. Its site stays. */
export function deleteDive(args: Args, step: EditStep): DeleteDiveResult {
  step.changesNoDive();
  const dive = requireDive(args);
  step.isAbout(dive);
  deleteSingleDive(state.log, state.log.dives.indexOf(dive));
  return { dives: state.log.dives.length, trips: state.log.trips.length };
}

// AI-generated (Claude)
// Port of cpp/shim/selection.cpp: which dive is the current one.

import { type Dive, state } from './model';

/** The core's globals `current_dive` and `amount_selected`. */
export const selection = {
  currentDive: null as Dive | null,
  amountSelected: 0,
};

/** A load or an undo can take the current dive out of the log without telling. */
const stillInLog = (dive: Dive | null): dive is Dive =>
  dive !== null && state.log.dives.includes(dive);

export function selectSingleDive(dive: Dive | null): void {
  if (stillInLog(selection.currentDive)) selection.currentDive.selected = false;
  selection.currentDive = dive;
  if (dive) dive.selected = true;
  selection.amountSelected = dive ? 1 : 0;
}

export function selectNewestVisibleDive(): void {
  const { dives } = state.log;
  for (let i = dives.length - 1; i >= 0; i -= 1) {
    if (!dives[i].hiddenByFilter) {
      selectSingleDive(dives[i]);
      return;
    }
  }
  selectSingleDive(null);
}

export function getDiveSelection(): Dive[] {
  return stillInLog(selection.currentDive) ? [selection.currentDive] : [];
}

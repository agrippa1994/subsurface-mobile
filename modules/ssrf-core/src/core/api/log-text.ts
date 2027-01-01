// AI-generated (Claude)
// The text of the log, for which the text of each dive is kept: of a log of thousands of
// dives, a save after an edit writes out only the ones that changed.
//
// The dive's entry goes when the history hears that the dive is about to change (history.ts),
// so that what is here is always what the dive would be written as.

import { state, type Dive, type DiveLog } from '../model';
import { saveDivesBuffer, saveOneDive } from '../save-xml';
import type { Steps } from '../steps';

const texts = new WeakMap<Dive, string>();

export function diveText(dive: Dive): string {
  let text = texts.get(dive);
  if (text === undefined) {
    text = saveOneDive(dive);
    texts.set(dive, text);
  }
  return text;
}

export const forgetDiveText = (dive: Dive): void => {
  texts.delete(dive);
};

/** Gives the text of one dive to another that is the same. */
export function moveDiveText(from: Dive, to: Dive): void {
  const text = texts.get(from);
  if (text === undefined) return;
  texts.set(to, text);
  texts.delete(from);
}

export const keptTextLength = (dive: Dive): number => texts.get(dive)?.length ?? 0;

/** A log as it is saved. */
export const logText = (log: DiveLog): string =>
  saveDivesBuffer(log, false, false, diveText).join('');

/** The same without anything kept, for the tests to compare with. */
export const freshLogText = (log: DiveLog): string => saveDivesBuffer(log, false, false).join('');

const PLACEHOLDER = '\0\n';

/**
 * What is around the dives: sites, trips, which dive is where, and the settings. Without the
 * fingerprints, which are in the file but in no log: a download adds to them, whether or not
 * anything comes of it, and so does a file that is read.
 */
export function textAroundDives(): string {
  const { fingerprints } = state;
  state.fingerprints = [];
  try {
    return saveDivesBuffer(state.log, false, false, () => PLACEHOLDER).join('');
  } finally {
    state.fingerprints = fingerprints;
  }
}

/** Gets the text of every dive ready, for what comes next to find it. */
export function* prepareDiveTexts(dives: readonly Dive[]): Steps<void> {
  for (const dive of [...dives]) {
    diveText(dive);
    yield;
  }
}

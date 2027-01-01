// AI-generated (Claude)
// Port of bindings/edit-step.h: what an edit tells the undo history of itself, in the place
// where it makes the change: which dives it changes, and the facts its undo is named by.
//
// Before it changes anything in the log, an edit calls one of the three `changes...`. That
// is when the history takes the state to go back to, and sets a copy of the dive aside. So
// unlike in C++, an edit that does not keep track has to say so, with `changesAnyDive()`.
// The tests compare after each edit (verifyHistory in history.ts).
//
// A method in the background may yield before that first call, and not after it: the change
// is one piece.

import type { Dive } from '../model';

/** The history's side of it. */
export type EditRecorder = {
  /** Takes the log as it is. Called before the first change. */
  begin(): void;
  /** Sets a copy of the dive aside. */
  keep(dive: Dive): void;
  keepAll(): void;
};

export class EditStep {
  /**
   * The plain facts of the change. src/models/logbook-history.ts has the wording. `kind` is the
   * name of the method unless it says otherwise.
   */
  readonly facts: Record<string, unknown> = {};

  constructor(private readonly recorder: EditRecorder) {}

  /**
   * It changes sites, trips, or which dives there are, but the text of no dive in the file.
   * `changes` may still follow.
   */
  changesNoDive(): void {
    this.recorder.begin();
  }

  /** This one, and no other that is not named too. */
  changes(dive: Dive): void {
    this.recorder.begin();
    this.recorder.keep(dive);
  }

  /** It cannot tell which, as an import that merges. Costs a copy of every dive. */
  changesAnyDive(): void {
    this.recorder.begin();
    this.recorder.keepAll();
  }

  /**
   * Names the undo after this dive. To be called before the change, for the dive to be named
   * as the diver knows it.
   */
  isAbout(dive: Dive): void {
    this.facts.diveNumber = dive.number;
    if (dive.diveSite) this.facts.diveSite = dive.diveSite.name;
  }
}

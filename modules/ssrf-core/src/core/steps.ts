// AI-generated (Claude)
// Long work in pieces. What parses a file or goes over the whole log is a generator that
// yields every now and then, between two dives. A plain call runs it to its end; a call in
// the background lets the screen have the thread in between.
//
// Such work builds something of its own and puts it in place at its end, in one piece: a
// call that comes in between two steps finds the log as it was.

export type Steps<T> = Generator<void, T, void>;

/** To the end, at once. */
export function runSteps<T>(steps: Steps<T>): T {
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
  }
}

/** Half a frame at 60 Hz, which leaves the other half to the screen. */
const SLICE_MS = 8;

/** To the end, giving way to whatever else waits for the thread after each slice. */
export async function runStepsInBackground<T>(steps: Steps<T>): Promise<T> {
  for (;;) {
    const until = Date.now() + SLICE_MS;
    do {
      const step = steps.next();
      if (step.done) return step.value;
    } while (Date.now() < until);
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }
}

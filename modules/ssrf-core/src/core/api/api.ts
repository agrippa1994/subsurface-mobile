// AI-generated (Claude)
// Port of bindings/api.cpp: the core's one entry point. JSON in both directions; see
// API.md for the methods and their keys, and methods-table.ts for who answers them.
//
// `call` answers at once. `callAsync` gives way to the screen between two steps of a method
// that has steps, and until such a method is done, the log is as it was before: see steps.ts.
// Only one works in the background at a time. A call that changes the log meanwhile does
// not wait for a turn but finishes the one in the background first, as if it had come after
// it. A call that only reads gets the log as it is.

import { fail, takeErrors } from '../errors';
import { runStepsInBackground, type Steps } from '../steps';
import { isObject, type Args } from './args';
import { historyRun, historyTakeChange } from './history';
import { methods, type Method } from './methods-table';

function findMethod(name: string): Method {
  return methods.get(name) ?? fail(`unknown method '${name}'`);
}

function parseArgs(json: string): Args {
  const args: unknown = json === '' ? {} : JSON.parse(json);
  return isObject(args) ? args : fail('arguments must be a JSON object');
}

/** A call on its way. */
class Job {
  /** The envelope, once it is done. */
  reply: string | undefined;
  /** What the core had to say of it. Kept apart from that of the calls in between. */
  private readonly errors: string[] = [];
  private steps: Steps<unknown> | undefined;

  constructor(
    private readonly method: string,
    private readonly argsJson: string,
  ) {}

  /** One step further. Does nothing when it is done. */
  advance(): void {
    if (this.reply !== undefined) return;
    takeErrors();
    let envelope: object;
    try {
      this.steps ??= historyRun(findMethod(this.method), parseArgs(this.argsJson));
      const step = this.steps.next();
      this.errors.push(...takeErrors());
      if (!step.done) return;
      // Messages that did not stop the call are worth hearing of, too.
      envelope = {
        ok: true,
        result: step.value,
        ...(this.errors.length ? { errors: this.errors } : {}),
      };
    } catch (error) {
      this.errors.push(...takeErrors());
      const message = error instanceof Error ? error.message : String(error);
      envelope = { ok: false, error: message, errors: this.errors };
    }
    // On any reply: an edit that failed half way has still changed the history.
    const history = historyTakeChange();
    this.reply = JSON.stringify(history ? { ...envelope, history } : envelope);
  }

  finish(): string {
    while (this.reply === undefined) this.advance();
    return this.reply;
  }

  /** To the end, whoever brings it there. */
  *follow(): Steps<string> {
    while (this.reply === undefined) {
      this.advance();
      if (this.reply === undefined) yield;
    }
    return this.reply;
  }
}

let inBackground: Job | undefined;
let queue: Promise<unknown> = Promise.resolve();

/** Saving leaves the log alone, but writes what the one in the background may replace. */
const waits = (method: string): boolean =>
  method === 'saveToXML' || (methods.get(method)?.effect ?? 'reads') !== 'reads';

/** Runs a method. Never throws: the reply says what went wrong. */
export function call(method: string, argsJson: string): string {
  if (inBackground && waits(method)) inBackground.finish();
  return new Job(method, argsJson).finish();
}

/** The same in the background, after those asked for before. */
export function callAsync(method: string, argsJson: string): Promise<string> {
  const reply = queue.then(async () => {
    const job = new Job(method, argsJson);
    inBackground = job;
    try {
      return await runStepsInBackground(job.follow());
    } finally {
      inBackground = undefined;
    }
  });
  queue = reply;
  return reply;
}

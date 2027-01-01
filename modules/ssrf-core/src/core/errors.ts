// AI-generated (Claude)
// core/errorhelper.h: what the core has to say of a file while it goes on reading it. The
// reply of a call carries these beside its result (see call() in api.ts).

/** An argument or a file the API refuses. Becomes the reply's `error`. */
export class CoreError extends Error {}

export function fail(message: string): never {
  throw new CoreError(message);
}

let messages: string[] = [];

/** `report_error()`. Always an error the user should hear of, never a reason to stop. */
export function reportError(message: string): void {
  messages.push(message);
}

/** `report_info()`, for the developer. The app has nobody to tell. */
export function reportInfo(_message: string): void {}

/** What was reported since the last call of this. */
export function takeErrors(): string[] {
  const taken = messages;
  messages = [];
  return taken;
}

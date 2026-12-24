// AI-generated (Claude)
// The smallest patch between two states of a form.
//
// It has to be the smallest: the bindings overwrite every field a patch names, so a field
// sent back untouched would put a stale value over whatever changed meanwhile.

/** The fields of `after` that are other than in `before`. Both in the form they are saved in. */
export function changedFields<T extends object>(before: T, after: T): Partial<T> {
  const changed: Partial<T> = {};
  for (const key of Object.keys(after) as (keyof T)[]) {
    if (after[key] !== before[key]) {
      changed[key] = after[key];
    }
  }
  return changed;
}

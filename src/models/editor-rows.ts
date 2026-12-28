// AI-generated (Claude)
// What the rows of every list a diver edits need: a key of their own, and what is wrong with
// them by that key.

let last = 0;

/** A key no other row has. A row keeps it while it is edited, so that it keeps the focus. */
export function rowKey(list: string): string {
  last += 1;
  return `${list}-${last}`;
}

/** What is wrong with each row, by its key. Empty when nothing is. */
export type RowErrors = Record<string, string>;

export function rowErrors<Draft extends { key: string }>(
  drafts: readonly Draft[],
  mistakeOf: (draft: Draft) => string | null,
): RowErrors {
  const errors: RowErrors = {};
  for (const draft of drafts) {
    const mistake = mistakeOf(draft);
    if (mistake !== null) {
      errors[draft.key] = mistake;
    }
  }
  return errors;
}

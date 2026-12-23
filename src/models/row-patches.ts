// AI-generated (Claude)
// From the rows of an editor to the patch of a list, for a dive's cylinders and its weights.

type RowDraft = { sourceIndex: number | null };

/** One field of a row: what the editor shows of it, and what it says to the bindings. */
export type RowField<Draft, Patch> = {
  shown: (draft: Draft) => unknown;
  patch: (draft: Draft) => Partial<Patch>;
};

/**
 * The list as the patch wants it, or null when the drafts describe exactly the rows the
 * dive already has - in which case the key is left out and the module skips that path.
 *
 * The array is always the *complete* resulting list, because that is what the bindings
 * expect: a row missing from it is one the user deleted. Inside an entry only the fields
 * the user touched are named, so an untouched row crosses as `{ sourceIndex: n }`.
 *
 * "Touched" is decided on what is *shown*, not on the parsed number, and that distinction
 * is the whole reason this is not a plain value comparison. A draft field is a rendering:
 * 9987 ml shows as "10" litres and 5987 g as "6" kg. Re-parsing those would hand back 10000
 * and 6000 and quietly rewrite them on a save the user thought only changed the notes.
 * Comparing with what the same row would be seeded with makes an untouched field untouched
 * by construction.
 */
export function buildRowPatches<Row, Draft extends RowDraft, Patch extends { sourceIndex?: number }>(
  rows: readonly Row[],
  drafts: readonly Draft[],
  seed: (row: Row, index: number) => Draft,
  fields: readonly RowField<Draft, Patch>[],
): Patch[] | null {
  let changed = drafts.length !== rows.length;
  let previous = -1;

  // A row that moved up because an earlier one was deleted is unchanged in itself, but its
  // position is not: the bindings need every entry.
  const entries = drafts.map((draft) => {
    const { sourceIndex } = draft;
    // What the editor put in the fields when it opened this row.
    const opened = sourceIndex === null ? undefined : seed(rows[sourceIndex], sourceIndex);
    const touched = fields.filter(
      ({ shown }) => opened === undefined || shown(opened) !== shown(draft),
    );
    changed ||= touched.length > 0;
    if (sourceIndex !== null) {
      // The order the bindings enforce, checked here so that the editor can report it.
      if (sourceIndex <= previous) {
        throw new Error('The rows of a dive may not be reordered.');
      }
      previous = sourceIndex;
    }
    return Object.assign(
      sourceIndex === null ? {} : { sourceIndex },
      ...touched.map(({ patch }) => patch(draft)),
    ) as Patch;
  });
  return changed ? entries : null;
}

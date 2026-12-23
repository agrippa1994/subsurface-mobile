// AI-generated (Claude)
// The dives marked in the list, and what is being done with them.
import { useCallback, useMemo, useState } from 'react';

import { selectionChanged } from '@/lib/haptics';
import { logbookStamp } from '@/lib/logbook-persist';
import type { DiveSummary } from '@/models';
import type { LogbookStamp } from '@/models/logbook-stamp';

type State =
  | { mode: 'off' }
  | { mode: 'selecting'; ids: ReadonlySet<number> }
  /** `stamp` is of the logbook the bulk editor was opened on. */
  | { mode: 'editing'; ids: ReadonlySet<number>; stamp: LogbookStamp };

const OFF: State = { mode: 'off' };

export type DiveSelection = State & {
  /** The marked dives, in the order of the list. */
  dives: DiveSummary[];
  /** Marks these and no others. None is where "Select" begins. */
  select: (ids?: Iterable<number>) => void;
  toggle: (id: number) => void;
  edit: () => void;
  closeEditor: () => void;
  clear: () => void;
};

/**
 * Kept with the dive list it was made on: a selection over a list that has since changed
 * would act on dives the user no longer sees marked. That also ends selection mode once
 * the trip picker has moved the dives.
 */
export function useDiveSelection(dives: DiveSummary[]): DiveSelection {
  const [kept, keep] = useState({ state: OFF, of: dives });
  const state = kept.of === dives ? kept.state : OFF;
  const set = useCallback((next: State) => keep({ state: next, of: dives }), [dives]);
  const ids = state.mode === 'off' ? null : state.ids;

  const marked = useMemo(() => (ids ? dives.filter((dive) => ids.has(dive.id)) : []), [dives, ids]);
  const select = useCallback(
    (next: Iterable<number> = []) => set({ mode: 'selecting', ids: new Set(next) }),
    [set],
  );
  const toggle = useCallback(
    (id: number) => {
      const next = new Set(ids);
      if (!next.delete(id)) {
        next.add(id);
      }
      selectionChanged();
      set({ mode: 'selecting', ids: next });
    },
    [ids, set],
  );
  const edit = useCallback(() => {
    if (ids && marked.length > 0) {
      set({ mode: 'editing', ids, stamp: logbookStamp() });
    }
  }, [ids, marked.length, set]);

  return {
    ...state,
    dives: marked,
    select,
    toggle,
    edit,
    closeEditor: useCallback(() => select(ids ?? []), [ids, select]),
    clear: useCallback(() => set(OFF), [set]),
  };
}

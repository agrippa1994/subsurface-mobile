import { applyPacking, type Packing } from '@/models/packing';
type Book = { packing: Packing[]; revision: string };
type Progress = { kind: 'toggle'; id: string; index: number } | { kind: 'reset'; id: string };

/** Keep taps ordered while collapsing intermediate snapshots into the next write. */
export function progressQueue<B extends Book>(
  save: (base: B, lists: Packing[]) => Promise<B>,
  publish: (book: B) => void,
  display: (lists: Packing[] | undefined) => void,
  failed: (error: unknown, retry: () => void, discard: () => void) => void,
) {
  let active = false;
  let pending: Packing[] | undefined;
  let base: B;
  async function flush() {
    if (active) return;
    active = true;
    try {
      while (pending) {
        const writing: Packing[] = pending;
        base = await save(base, writing);
        publish(base);
        if (pending === writing) pending = undefined;
      }
      display(undefined);
      active = false;
    } catch (error) {
      failed(
        error,
        () => {
          active = false;
          void flush();
        },
        () => {
          pending = undefined;
          active = false;
          display(undefined);
        },
      );
    }
  }
  return (book: B, action: Progress) => {
    if (!pending) base = book;
    if (action.kind === 'toggle') {
      const list = (pending ?? book.packing).find((l) => l.id === action.id);
      if (!list || list.template || !list.lines[action.index]) return;
      pending = applyPacking(pending ?? book.packing, {
        ...action,
        kind: 'check',
        packed: !list.lines[action.index].packed,
      });
    } else pending = applyPacking(pending ?? book.packing, action);
    display(pending);
    void flush();
  };
}

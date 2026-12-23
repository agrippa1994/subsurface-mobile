// AI-generated (Claude)
import type { Packing } from '@/models/packing';
export type EditorTarget =
  | { mode: 'template' }
  | { mode: 'trip'; source?: Packing }
  | { mode: 'edit' | 'duplicate'; source: Packing };
export function destination(lists: Packing[], { mode, id }: { mode?: string; id?: string }) {
  const source = lists.find((l) => l.id === id);
  const invalid = { kind: 'invalid' } as const;
  if (id !== undefined && !source) return invalid;
  switch (mode) {
    case undefined:
      return source ? ({ kind: 'detail', source } as const) : ({ kind: 'overview' } as const);
    case 'trip':
      return source && !source.template
        ? invalid
        : ({ kind: 'editor', target: { mode, source } } as const);
    case 'template':
      return source ? invalid : ({ kind: 'editor', target: { mode } } as const);
    case 'duplicate':
    case 'edit':
      return source ? ({ kind: 'editor', target: { mode, source } } as const) : invalid;
    default:
      return invalid;
  }
}

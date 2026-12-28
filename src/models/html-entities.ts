// AI-generated (Claude)
// The characters HTML writes with a name or a number. The core's planner notes have them, and
// so do names and texts in SSI's database.

const NAMED = new Map([
  ['amp', '&'],
  ['apos', "'"],
  ['Delta', 'Δ'],
  ['gt', '>'],
  ['lt', '<'],
  ['mdash', '—'],
  ['nbsp', ' '],
  ['quot', '"'],
]);

/** The arrows are outside what the system font draws on every version; so says the Qt model. */
const CODE_POINTS: Record<number, string> = { 10136: '↓', 10137: '→', 10138: '↑' };

/** Leaves what it does not know as it is: a "&" is not always the start of one. */
export function decodeEntities(text: string): string {
  return text.replace(/&(#\d+|\w+);/g, (whole, name: string) => {
    if (name.startsWith('#')) {
      const code = Number(name.slice(1));
      return CODE_POINTS[code] ?? (code <= 0x10ffff ? String.fromCodePoint(code) : whole);
    }
    return NAMED.get(name) ?? whole;
  });
}

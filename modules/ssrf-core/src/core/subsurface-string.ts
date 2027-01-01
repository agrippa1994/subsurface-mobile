// AI-generated (Claude)
// Port of core/subsurface-string.{h,cpp} and parse.cpp's trimming, as far as JavaScript has no
// equal. Trimming means the white space of ASCII: String.trim() would take a no-break space too.

import { isSpace } from './strtod';

/** `trimspace()`, `utf8_string_std()` */
export function trimspace(text: string): string {
  let from = 0;
  let to = text.length;
  while (from < to && isSpace(text.charCodeAt(from))) from += 1;
  while (to > from && isSpace(text.charCodeAt(to - 1))) to -= 1;
  return from === 0 && to === text.length ? text : text.slice(from, to);
}

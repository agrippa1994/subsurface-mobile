// AI-generated (Claude)
// Port of cpp/shim/qthelper.cpp, as far as something calls it.

import { pad2 } from './format';
import { prefs } from './prefs';

/** Today as prefs.dateFormatShort has it. */
export function getCurrentDate(): string {
  const now = new Date();
  const year = String(now.getFullYear());
  const month = pad2(now.getMonth() + 1);
  const day = pad2(now.getDate());
  switch (prefs.dateFormatShort) {
    case 'yyyy-MM-dd':
      return `${year}-${month}-${day}`;
    case 'dd.MM.yyyy':
    case 'd.M.yyyy':
      return `${day}.${month}.${year}`;
    case 'MM/dd/yyyy':
    case 'M/d/yy':
      return `${month}/${day}/${year}`;
    default:
      return `${month}/${day}/${year.slice(2)}`;
  }
}

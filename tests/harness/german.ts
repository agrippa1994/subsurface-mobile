// AI-generated (Claude)

import { setLanguage } from '../../src/i18n';

/** What `read` answers while the app speaks German. */
export function inGerman<T>(read: () => T): T {
  setLanguage('de');
  try {
    return read();
  } finally {
    setLanguage('en');
  }
}

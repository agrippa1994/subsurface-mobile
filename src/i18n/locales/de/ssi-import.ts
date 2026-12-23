// AI-generated (Claude)
import type en from '../en/ssi-import';

const ssiImport: typeof en = {
  result: {
    added_one: '{{count}} Tauchgang hinzugefügt.',
    added_other: '{{count}} Tauchgänge hinzugefügt.',
    present_one: '{{count}} Tauchgang bereits im Logbuch.',
    present_other: '{{count}} Tauchgänge bereits im Logbuch.',
    duplicates_one: '{{count}} Duplikat in SSI übersprungen.',
    duplicates_other: '{{count}} Duplikate in SSI übersprungen.',
    unreadable_one: '{{count}} Eintrag hatte kein verwendbares Datum und konnte nicht gelesen werden.',
    unreadable_other: '{{count}} Einträge hatten kein verwendbares Datum und konnten nicht gelesen werden.',
  },
  ssiLogbook: 'SSI-Logbuch',
  importFailed: 'Import von SSI nicht möglich',
  replaced: 'Logbuch ersetzt',
  replaceFailed: 'Das Logbuch konnte nicht ersetzt werden',
  replaceTitle_one: 'Durch {{count}} SSI-Tauchgang ersetzen?',
  replaceTitle_other: 'Durch {{count}} SSI-Tauchgänge ersetzen?',
  replaceRemoved_one: 'Der {{count}} Tauchgang in diesem Logbuch wird entfernt, einschließlich deiner Änderungen und der ursprünglichen Tauchcomputerdaten.',
  replaceRemoved_other: 'Alle {{count}} Tauchgänge in diesem Logbuch werden entfernt, einschließlich deiner Änderungen und der ursprünglichen Tauchcomputerdaten.',
  replaceLost_one: '{{count}} Tauchgang, der nicht bei SSI ist, geht verloren.',
  replaceLost_other: '{{count}} Tauchgänge, die nicht bei SSI sind, gehen verloren.',
  replaceCopied: 'Von jedem gibt es eine Kopie bei SSI.',
  replaceFinal: 'Das kann nicht widerrufen werden. Exportiere das Logbuch vorher, wenn du es vielleicht zurück möchtest.',
  importCount: '{{count}} importieren',
  replacing: 'Logbuch wird ersetzt...',
  importing: 'Tauchgänge werden importiert...',
  allIn: 'Alle SSI-Tauchgänge sind in diesem Logbuch',
  newDives_one: '{{count}} neuer Tauchgang',
  newDives_other: '{{count}} neue Tauchgänge',
  newSelected: '{{dives}}, {{selected}} ausgewählt',
  selectNone: 'Keine auswählen',
  alreadyIn: 'bereits im Logbuch',
  inLogbook: 'im Logbuch',
  offline: 'Verbinde dich, um dein SSI-Logbuch zu lesen',
  readFailed: 'Dein SSI-Logbuch konnte nicht gelesen werden',
  noDives: 'Keine Tauchgänge in deinem SSI-Logbuch',
  reading: 'Dein SSI-Logbuch wird gelesen',
  replaceFooter:
    'Entfernt jeden Tauchgang in diesem Logbuch und setzt alle deine SSI-Tauchgänge an ihre Stelle.',
  replaceAll: 'Logbuch durch alle SSI-Tauchgänge ersetzen',
};

export default ssiImport;

// AI-generated (Claude)
import type en from '../en/tools';

const tools: typeof en = {
  packing: {
    invalid: 'Liste nicht verfügbar',
    conflict: 'Bitte benenne diesen Eintrag um oder entferne ihn:',
    saveFailed: 'Packfortschritt konnte nicht gespeichert werden',
    retry: 'Erneut versuchen',
    discardChanges: 'Ungesicherte Änderungen verwerfen?',

    tripName: 'Reisename',
    templateName: 'Vorlagenname',
    start: 'Reise starten',
    sources: 'Gespeicherte Einträge',
    clipboard: 'Aus Zwischenablage einfügen',
    help: 'Ein Eintrag pro Zeile. Aufzählungszeichen und Kästchen werden entfernt.',
    addSection: 'Abschnitt hinzufügen',
    items: 'Einträge',
    packed: 'gepackt',
    complete: 'Alles gepackt',
    more: 'Weitere Aktionen',
    noResults: 'Keine Treffer',
    emptyClipboard: 'Kopiere zuerst eine Liste und tippe dann auf Einfügen.',
    templateHint: 'Erstelle eine Vorlage und verwende sie für jede Reise wieder.',
    empty: 'Noch keine Einträge',
    apply: 'Zur Liste hinzufügen',
    tripsHint: 'Erstelle eine Reise, um beim Packen den Überblick zu behalten.',

    title: 'Packlisten',
    summary: 'Vorlagen kombinieren und Ausrüstung abhaken',
    trip: 'Neue Reise',
    template: 'Neue Vorlage',
    templates: 'Vorlagen',
    section: 'Abschnitt (optional)',
    paste: 'Eintrag pro Zeile einfügen',
    append: 'Einträge hinzufügen',
    preview: 'Vorschau',
    duplicate: 'Duplizieren',
    reset: 'Zurücksetzen',
    confirm: 'Alle Häkchen entfernen?',
    hide: 'Gepacktes ausblenden',
    gear: 'Ausrüstung',
    configs: 'Konfigurationen',
    copy: 'Kopie',
    discard: 'Diese Liste löschen?',
    add: 'Hinzufügen',
    trips: 'Reisen',
    search: 'Suchen',
    edit: 'Bearbeiten',
    unavailable: 'Zuerst ein Logbuch öffnen',
  },
  equipment: {
    title: 'Ausrüstung',
    summary: 'Inventar, Wartung und Konfigurationen',
  },
  planner: {
    title: 'Tauchgangsplaner',
    summary: 'Laufzeit, Stopps und Gas für einen geplanten Tauchgang',
  },
  gas: {
    title: 'Gasrechner',
    summary: 'MOD und END jedes Gemischs und das beste Gemisch für eine Tiefe',
  },
  nitrox: {
    title: 'Nitrox',
    summary: 'MOD, bestes Gemisch und Nullzeit im Vergleich zu Luft',
  },
  surfaceGf: {
    title: 'Oberflächen-GF',
    summary: 'Entsättigung nach deinem letzten Tauchgang, jetzt und bei deinem nächsten Einstieg',
  },
};

export default tools;

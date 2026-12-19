// AI-generated (Claude)
import type en from '../en/health';

const health: typeof en = {
  section: 'Apple Health',
  toggle: 'Tauchgänge mit Apple Health synchronisieren',
  status: {
    label: 'Status',
    off: 'Aus',
    noAccess: 'Kein Zugriff: in der Health-App erlauben',
    syncing: 'Wird synchronisiert...',
    syncingProgress: 'Synchronisiere {{done}} von {{total}}...',
    error: 'Abgebrochen: {{error}}',
    failed_one: '{{count}} Tauchgang konnte nicht geschrieben werden',
    failed_other: '{{count}} Tauchgänge konnten nicht geschrieben werden',
    elsewhere_one: 'Aktuell; {{count}} Tauchgang ist bereits von einer anderen App in Health',
    elsewhere_other: 'Aktuell; {{count}} Tauchgänge sind bereits von einer anderen App in Health',
    conflicts: 'Mögliche Duplikate oder Konflikte in Health prüfen ({{count}})',
    incomplete: 'Daten unvollständig. Health-Berechtigungen prüfen ({{count}})',
    upToDate: 'Aktuell',
    waiting: 'Wartet auf das Logbuch',
    removing: 'Wird entfernt...',
  },
  lastSync: 'Letzte Synchronisierung',
  syncNow: 'Jetzt synchronisieren',
  removeAll: 'Tauchgänge aus Apple Health entfernen',
  footer:
    'Subsurface exportiert Tauchgänge mit erlaubten Messwerten, Standort und Logbuchdetails. Lesbare Tauchtrainings werden auf mögliche Duplikate geprüft. Unsichere Treffer und widersprüchliche Änderungen bleiben unverändert. Prüfe sie in Health.',
  noAccessTitle: 'Kein Zugriff auf Apple Health',
  noAccessMessage:
    'Subsurface darf keine Trainings schreiben. Erlaube es in der Health-App unter deinem Profil, Apps, Subsurface.',
  openHealth: 'Health öffnen',
  failed: 'Apple Health',
  removeTitle: 'Tauchgänge aus Apple Health entfernen?',
  removeMessage:
    'Alle Trainings, die Subsurface geschrieben hat, werden samt ihren Messwerten aus Apple Health entfernt, und die Synchronisierung wird ausgeschaltet. Dein Logbuch bleibt unverändert.',
  remove: 'Entfernen',
  removedTitle: 'Entfernt',
  removedMessage_one: '{{count}} Tauchgang wurde aus Apple Health entfernt.',
  removedMessage_other: '{{count}} Tauchgänge wurden aus Apple Health entfernt.',
};

export default health;

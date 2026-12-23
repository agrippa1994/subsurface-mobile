// AI-generated (Claude)
// Import and export decisions that are not about rendering: which files the
// picker offers, what an import is called, and how a result reads.
//
// The module detects a file's format from its contents, not its name (see
// modules/ssrf-core/src/index.ts), so nothing here maps an extension to a
// parser. Names matter for two other things only: what the document picker
// lets the user choose, and whether a file is a whole logbook - which is the
// difference between "open this instead" and "merge this in".

import type { CsvFormat, DiveSummary, ImportResult } from '@/models';
import { t } from '@/i18n';

/**
 * What the document picker accepts. These are MIME types, not UTIs:
 * expo-document-picker resolves each entry with `UTType(mimeType:)` and
 * silently drops the ones that do not resolve, so a UTI such as
 * `org.subsurface.ssrf` would leave the picker with nothing selectable.
 * `application/xml` covers .ssrf (its declared type conforms to public.xml,
 * see app.config.ts). `application/octet-stream` resolves to `public.data`,
 * the catch-all for the Suunto formats, which have no registered type of
 * their own (.sde, .db) and would otherwise be greyed out in Files.
 */
export const IMPORT_DOCUMENT_TYPES = [
  'application/xml',
  // What Android file providers commonly report for .xml files.
  'text/xml',
  'application/json',
  'application/zip',
  'application/octet-stream',
];

/** Extensions that hold a whole logbook, which the app can open in place of its own. */
const LOGBOOK_EXTENSIONS = ['ssrf', 'xml'];

export function fileExtension(name: string): string {
  const at = name.lastIndexOf('.');
  return at < 0 ? '' : name.slice(at + 1).toLowerCase();
}

/**
 * True for a file that could be a logbook rather than a single-dive export.
 * A `.xml` may be either (a Suunto DM4 export is one dive), so this only says
 * that replacing is worth offering - it is not a claim about the contents.
 */
export function isLogbookName(name: string): boolean {
  return LOGBOOK_EXTENSIONS.includes(fileExtension(name));
}

/** `subsurface-2026-08-14.ssrf`: sorts by date and says what wrote it. */
export function exportFileName(when: Date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `subsurface-${when.getFullYear()}-${pad(when.getMonth() + 1)}-${pad(when.getDate())}.ssrf`;
}

/** The CSV formats in the order the export menu offers them, with their labels. */
export const CSV_FORMATS: readonly {
  format: CsvFormat;
  readonly label: string;
  readonly description: string;
}[] = (['details', 'summary', 'profile'] as const).map((format) => ({
  format,
  get label() {
    return t(`transfer.csv.${format}.label`);
  },
  get description() {
    return t(`transfer.csv.${format}.description`);
  },
}));

/**
 * `dive-12-2026-08-14-details.csv`. The date is read in UTC because
 * `dive::when` is the logged wall-clock time stored as if it were UTC (see
 * models/dive-list.ts); an unnumbered dive leaves the number out.
 */
export function csvFileName(dive: Pick<DiveSummary, 'number' | 'when'>, format: CsvFormat): string {
  const date = new Date(dive.when * 1000).toISOString().slice(0, 10);
  const number = dive.number > 0 ? `-${dive.number}` : '';
  return `dive${number}-${date}-${format}.csv`;
}

/** `dive-2026-08-14.ssrf`. Without the number, which is the sender's. */
export function sharedDiveFileName({ when }: Pick<DiveSummary, 'when'>): string {
  return `dive-${new Date(when * 1000).toISOString().slice(0, 10)}.ssrf`;
}

/** The dives a shared one coincides with: "Dive 7, Blue Hole". */
export function describeOverlaps(dives: readonly DiveSummary[]): string {
  return dives
    .map(({ number, siteName }) =>
      [number > 0 ? t('history.dive.number', { number }) : '', siteName].filter(Boolean).join(', ') ||
      t('common.dive'),
    )
    .join('\n');
}

/**
 * The import summary the app shows. Merged dives are worth naming explicitly:
 * importing the same file twice is a no-op by design, and without a word for it
 * that looks like the import silently failed.
 */
/**
 * True when an import's outcome is more than the toast's "12 dives imported": it
 * added nothing, so no toast comes, or it left something out.
 */
export function importNeedsExplaining(result: ImportResult): boolean {
  return result.added === 0 || result.failed > 0;
}

export function describeImport(result: ImportResult): string {
  const parts: string[] = [];
  if (result.added > 0) {
    parts.push(t('transfer.import.added', { count: result.added }));
  }
  if (result.merged > 0) {
    parts.push(t('transfer.import.merged', { count: result.merged }));
  }
  if (result.failed > 0) {
    parts.push(t('transfer.import.failed', { count: result.failed }));
  }
  if (parts.length === 0) {
    return t('transfer.import.nothing');
  }
  return t('transfer.import.summary', { parts: parts.join(', '), count: result.dives });
}

// AI-generated (Claude)
// Port of bindings/import.cpp: reading dives out of other files, and merging them into the
// logbook.
//
// A file is read into a log of its own, in steps. Only the merge at the end touches the
// logbook, in one piece.

import { updateCylinderRelatedInfo } from '../divelist';
import { addImportedDives, ImportFlags, processLoadedDives } from '../divelog';
import { fail } from '../errors';
import { parseDm4Buffer, parseDm5Buffer } from '../import-suunto';
import { suuntoJsonImport } from '../import-suunto-json';
import { DiveLog, state } from '../model';
import { looksLikeSqlite, SqliteDatabase, SqliteError } from '../sqlite';
import { runSteps, type Steps } from '../steps';
import { isSpace } from '../strtod';
import { decodeXml } from '../xml/reader';
import { readSource, type Args } from './args';
import { dcDownloadAccept } from './download';
import type { EditStep } from './edit-step';
import { parseXml } from './logbook-io';
import { decodeSuuntoDm4Profile } from './suunto-xml';
import { looksLikeZip, zipReadAll } from './zip-reader';

/** The reply of an import, and of a download that is accepted. */
export type ImportCounts = {
  added: number;
  /** Those that were there already. */
  merged: number;
  /** The files of an archive that could not be read. */
  failed: number;
  /** In the logbook, now. */
  dives: number;
  sites: number;
};

/** SAC, OTU and CNS are computed, which for a dive that is new nobody has done. */
function* computeDerived(log: DiveLog): Steps<void> {
  for (const dive of log.dives) {
    updateCylinderRelatedInfo(state.log.dives, dive);
    yield;
  }
}

/** Uses `log` up. `imported` is how many dives were read, which are in it already. */
function mergeIntoLogbook(
  log: DiveLog,
  imported: number,
  failed: number,
  flags: number,
): ImportCounts {
  const before = state.log.dives.length;
  addImportedDives(state.log, log, flags);
  const added = state.log.dives.length - before;
  // Leaves the logbook as opening its file again would. The core groups the imported dives
  // among themselves, which a load does not.
  processLoadedDives(state.log);
  return {
    added,
    merged: imported - added,
    failed,
    dives: state.log.dives.length,
    sites: state.log.sites.length,
  };
}

/**
 * Merges the dives picked from a download. The computer knows better than the log, and a dive
 * that overlaps with one in the log is the same dive.
 */
export function acceptDownload(args: Args, step: EditStep): ImportCounts {
  return dcDownloadAccept(args, (log, imported) => {
    runSteps(computeDerived(log));
    step.changesAnyDive();
    const flags = ImportFlags.PREFER_IMPORTED | ImportFlags.IS_DOWNLOADED;
    return mergeIntoLogbook(log, imported, 0, flags);
  });
}

// --- Files ---------------------------------------------------------------------------------

function looksLikeJson(bytes: Uint8Array): boolean {
  let at = 0;
  while (at < bytes.length && isSpace(bytes[at])) at += 1;
  return bytes[at] === 0x7b;
}

/** DM5 has the profile in SampleBlob, and DM4 in ProfileBlob, which DM5 has too. */
function* parseSuuntoDatabase(bytes: Uint8Array, name: string, log: DiveLog): Steps<void> {
  let database: SqliteDatabase;
  let schema: string;
  try {
    database = new SqliteDatabase(bytes);
    schema = database.table('Dive')?.sql.toLowerCase() ?? '';
  } catch (error) {
    if (!(error instanceof SqliteError)) throw error;
    schema = '';
  }
  const parse = schema.includes('sampleblob')
    ? parseDm5Buffer
    : schema.includes('profileblob')
      ? parseDm4Buffer
      : fail(`unrecognized database schema (expected Suunto DM4 or DM5): ${name}`);
  try {
    yield* parse(database!, log);
  } catch (error) {
    if (!(error instanceof SqliteError)) throw error;
    fail(`failed to import ${name}`);
  }
}

/** Whatever XML the core reads, and its samples if it is of Suunto DM4. */
function* parseDocument(bytes: Uint8Array, name: string, log: DiveLog): Steps<boolean> {
  const text = decodeXml(bytes);
  const before = log.dives.length;
  if (!(yield* parseXml(name, text, log))) return false;
  yield* decodeSuuntoDm4Profile(text, log, before);
  return true;
}

/**
 * An archive of documents, one per dive. One that cannot be read is counted, and the others
 * are not lost for it. Returns how many.
 */
function* parseArchive(bytes: Uint8Array, name: string, log: DiveLog): Steps<number> {
  const entries = zipReadAll(bytes);
  if (entries.length === 0) fail(`archive contains no files: ${name}`);
  let failed = 0;
  let parsed = 0;
  for (const entry of entries) {
    // Of a .dld.
    if (entry.name.includes('pictures/')) continue;
    if (yield* parseDocument(entry.contents(), `${name}/${entry.name}`, log)) parsed += 1;
    else failed += 1;
  }
  if (!parsed && failed) fail(`no file in ${name} could be parsed`);
  return failed;
}

/**
 * Adds the dives of a file to `log`, whatever its format: that the contents tell, and not the
 * name. Returns how many of its files could not be read, if it is an archive.
 */
export function* readDives(bytes: Uint8Array, name: string, log: DiveLog): Steps<number> {
  if (bytes.length === 0) fail(`empty file: ${name}`);
  if (looksLikeZip(bytes)) return yield* parseArchive(bytes, name, log);
  if (looksLikeSqlite(bytes)) {
    yield* parseSuuntoDatabase(bytes, name, log);
  } else if (looksLikeJson(bytes)) {
    // What the Suunto app exports. A run is one of those too, and has no dive.
    const text = new TextDecoder().decode(bytes);
    if (!(yield* suuntoJsonImport(text, log))) fail(`no Suunto dive found in ${name}`);
  } else if (!(yield* parseDocument(bytes, name, log))) {
    fail(`failed to parse ${name}`);
  }
  return 0;
}

/** `{ path }` or `{ base64 }` */
export function* importFile(args: Args, step: EditStep): Steps<ImportCounts> {
  const { bytes, name } = readSource(args);
  const log = new DiveLog();
  const failed = yield* readDives(bytes, name, log);
  const imported = log.dives.length;
  if (!imported && !failed) fail(`no dives found in ${name}`);
  yield* computeDerived(log);
  step.changesAnyDive();
  return mergeIntoLogbook(log, imported, failed, ImportFlags.MERGE_ALL_TRIPS);
}

// AI-generated (Claude)
// Port of bindings/logbook-io.cpp: the logbook as a file. Loading, saving, and taking the place
// of the one before.
//
// A file is read into a log of its own, in steps, and that takes the place of the logbook at
// the end and in one piece. So a call in between finds the logbook that was there before.

import type { LoadResult, SaveResult } from '../../SsrfCore.types';
import { processLoadedDives } from '../divelog';
import { fail } from '../errors';
import { coreFiles } from '../host';
import { DiveLog, state } from '../model';
import { parseXmlBuffer } from '../parse-xml';
import { getDiveSelection, selectSingleDive } from '../selection';
import type { Steps } from '../steps';
import { decodeXml } from '../xml/reader';
import { getBool, readFile, readSource, requireString, writeFile, type Args } from './args';
import { logText } from './log-text';

/**
 * Parses one XML document into `log`, in any format there is a stylesheet for. False if it is
 * none of them. The one way in for XML.
 *
 * Autogrouping is off in this app, always: a trip exists because a file says it does, never
 * because two dives are within three days of each other. A file that was saved with it on
 * (`<autogroup state='1'/>`) would turn it on, so it is put back after every parse and before
 * anything that looks at it.
 */
export function* parseXml(name: string, text: string, log: DiveLog): Steps<boolean> {
  const error = yield* parseXmlBuffer(text, name, log);
  log.autogroup = false;
  return !error;
}

function* parseLogbook(bytes: Uint8Array, name: string): Steps<DiveLog> {
  if (bytes.length === 0) fail('empty logbook: ' + name);
  const text = decodeXml(bytes);
  yield;
  const log = new DiveLog();
  if (!(yield* parseXml(name, text, log))) fail('failed to parse ' + name);

  // Any well-formed document parses, and one that is no logbook gives nothing, as a recipe
  // does. That is a file picked by mistake. A logbook without dives can be opened: the app
  // can write one.
  const isEmpty = !log.dives.length && !log.sites.length && !log.trips.length;
  if (isEmpty && !text.includes('<divelog')) fail('no dives found in ' + name);
  yield;
  return log;
}

/** Makes `log` the logbook. It is sorted, and its newest dive selected. */
function install(log: DiveLog): LoadResult {
  state.log = log;
  processLoadedDives(log);
  return { dives: log.dives.length, sites: log.sites.length, trips: log.trips.length };
}

/** So that a crash in the middle never truncates the file: a sibling first, then a rename. */
function writeLogbook(path: string, contents: Uint8Array | string): SaveResult {
  const temporary = path + '.tmp';
  try {
    writeFile(temporary, contents);
    try {
      coreFiles().rename(temporary, path);
    } catch {
      fail(`failed to move ${temporary} into place`);
    }
  } catch (error) {
    if (coreFiles().exists(temporary)) coreFiles().remove(temporary);
    throw error;
  }
  return { path, dives: state.log.dives.length };
}

/**
 * If this fails the logbook is empty: the app then shows an error rather than dives that are
 * not in the file it asked for.
 */
export function* loadFromXml(args: Args): Steps<LoadResult> {
  try {
    const { bytes, name } = readSource(args);
    return install(yield* parseLogbook(bytes, name));
  } catch (error) {
    clearLogbook();
    throw error;
  }
}

export const saveToXml = (args: Args): SaveResult =>
  writeLogbook(requireString(args, 'path'), logText(state.log));

/**
 * Reads `source` and writes it to `path`, as it is or as this core writes it. Until the file is
 * in place the logbook stays what it was.
 */
export function* replaceLogbook(args: Args): Steps<LoadResult> {
  const source = requireString(args, 'source');
  const path = requireString(args, 'path');
  const preserve = getBool(args, 'preserveBytes', false);
  const bytes = readFile(source);
  const log = yield* parseLogbook(bytes, source);

  const previous = state.log;
  const [selected] = getDiveSelection();
  const result = install(log);
  try {
    writeLogbook(path, preserve ? bytes : logText(log));
  } catch (error) {
    state.log = previous;
    selectSingleDive(selected ?? null);
    throw error;
  }
  return result;
}

export function clearLogbook(): Record<string, never> {
  state.log = new DiveLog();
  selectSingleDive(null);
  return {};
}

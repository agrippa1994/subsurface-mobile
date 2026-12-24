// AI-generated (Claude)
import type { History } from './types';

/** The checkpoints as HealthJournal.swift keeps them. Refuses what is not whole. */
export function parseHistory(json: string): History {
  const history = JSON.parse(json);
  if (!history || typeof history !== 'object' || Array.isArray(history))
    throw Error('Invalid Health history');
  for (const [key, entry] of Object.entries(history as History)) {
    const remote = entry?.remote;
    if (
      !key.startsWith('subsurface:') ||
      typeof entry?.local !== 'string' ||
      typeof entry.alias !== 'string' ||
      (remote !== null &&
        (!remote ||
          remote.key !== entry.alias ||
          typeof remote.hash !== 'string' ||
          typeof remote.uuid !== 'string' ||
          !Number.isSafeInteger(remote.version) ||
          !Number.isInteger(remote.components)))
    ) {
      throw Error('Invalid Health checkpoint');
    }
  }
  return history;
}

// AI-generated (Codex)
import { strFromU8, strToU8 } from 'fflate';
import { limit, manifest, validate, type Snapshot } from '../portable';

type Read = (commit: string, path: string) => Promise<Uint8Array | null>;
const dives = 'logbook.ssrf';
const prefix = (path: string) => path.slice(0, path.lastIndexOf('/') + 1);

// Only the explicitly configured legacy filename may replace logbook.ssrf.
// Never use a path supplied by a remote manifest to choose a local destination.
export function gitManifest(bytes: Uint8Array, path: string, reading = false) {
  const filename = path.slice(prefix(path).length);
  if (
    !filename ||
    filename.includes('\\') ||
    filename.includes('\0') ||
    /^(manifest\.json|equipment\.json|configurations\.json|attachments)$/i.test(filename)
  )
    throw new Error('Reserved logbook path');
  if (filename === dives) return bytes;
  const value = JSON.parse(strFromU8(bytes));
  if (value.files.dives !== (reading ? filename : dives)) throw new Error('Different logbook path');
  value.files.dives = reading ? dives : filename;
  return strToU8(JSON.stringify(value, null, 2) + '\n');
}

export function compatible(local: Snapshot, remote: Snapshot, merge: boolean) {
  if (validate(local).id !== validate(remote).id) return false;
  return (
    !merge ||
    Object.keys({ ...local, ...remote }).every(
      (p) =>
        p === dives ||
        (local[p]?.length === remote[p]?.length && local[p].every((v, i) => remote[p][i] === v)),
    )
  );
}

export async function remoteSnapshot(
  read: Read,
  commit: string,
  path: string,
  data: Uint8Array | null,
) {
  const root = prefix(path);
  const bytes = await read(commit, root + 'manifest.json');
  if (!bytes) {
    for (const name of ['equipment.json', 'configurations.json']) {
      if (await read(commit, root + name)) throw new Error('Unmanaged file: ' + root + name);
    }
    return null;
  }
  if (!data) throw new Error('Missing logbook');
  const normalized = gitManifest(bytes, path, true);
  const files: Snapshot = { 'manifest.json': normalized, [dives]: data };
  let size = bytes.length + data.length;
  for (const name of manifest(normalized).paths) {
    if (files[name]) continue;
    const entry = await read(commit, root + name);
    if (!entry || (size += entry.length) > limit)
      throw new Error('Incomplete or oversized logbook');
    files[name] = entry;
  }
  validate(files);
  return files;
}

export async function additionalFiles(
  read: Read,
  parent: string | undefined,
  path: string,
  source: string,
  files: Snapshot,
) {
  const root = prefix(path);
  const local = prefix(source);
  const current = validate(files);
  const prior = parent ? await read(parent, root + 'manifest.json') : null;
  const previous = prior ? manifest(gitManifest(prior, path, true)) : null;
  if (previous && previous.id !== current.id) throw new Error('Different logbook');
  const pairs: string[] = [];
  for (const name of current.paths) {
    if (name === dives) continue;
    if (root + name === path || path.startsWith(root + name + '/'))
      throw new Error('Reserved logbook path');
    if (parent && !previous?.paths.includes(name) && (await read(parent, root + name)))
      throw new Error('Unmanaged file: ' + root + name);
    pairs.push(root + name, local + name);
  }
  for (const name of previous?.paths ?? []) {
    if (!current.paths.includes(name)) pairs.push(root + name, '');
  }
  return pairs;
}

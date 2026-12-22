// AI-generated (Claude)
// The C++ core takes plain filesystem paths, expo-file-system `file://` URIs. A
// name may hold any character, `#` and `%` included, so both directions go through
// here: a hand-built `'file://' + encodeURI(path)` leaves `#` alone and names
// another file.

/** The path of a `file://` URI. Anything else is taken to be a path already. */
export function toNativePath(uri: string): string {
  return uri.startsWith('file://') ? decodeURIComponent(uri.slice('file://'.length)) : uri;
}

export function fromNativePath(path: string): string {
  return 'file://' + path.split('/').map(encodeURIComponent).join('/');
}

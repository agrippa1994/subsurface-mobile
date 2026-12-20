/**
 * The C++ core takes plain filesystem paths, not URIs. expo-file-system hands
 * out `file:///...`, so the scheme is stripped before anything crosses the JSI
 * boundary.
 */
export function toNativePath(uri: string): string {
  return uri.startsWith('file://') ? decodeURI(uri.slice('file://'.length)) : uri;
}

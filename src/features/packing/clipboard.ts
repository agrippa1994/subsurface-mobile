// AI-generated (Claude)
import { paste } from '@/models/packing';

/** Native paste permission may resolve after more typing. Never capture editor state here. */
export async function appendClipboard(
  read: () => Promise<string>,
  update: (append: (text: string) => string) => void,
) {
  const value = await read();
  if (!paste(value).length) return false;
  update((text) => (text ? text + '\n' + value : value));
  return true;
}

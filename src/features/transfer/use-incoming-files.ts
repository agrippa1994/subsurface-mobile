// AI-generated (Claude)
// "Open in Subsurface" from Files, Mail or AirDrop (iOS), or "Open with" from a
// file manager, a mail or a chat app (Android).
//
// iOS hands the app a `file://` URL - a copy in the app's Inbox for a file sent
// by another app, or the file itself when it was opened in place. Android hands
// it a `content://` URL of the sending app's content provider (see the intent
// filters in app.config.ts). Either arrives the same way a deep link does,
// either as the URL that launched the app or through the linking event while
// it is running, so both are handled.
//
// Anything that is not a file URL is a real deep link and is left to
// expo-router.

import * as Linking from 'expo-linking';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useRef } from 'react';

import { recordProblem } from '@/lib/diagnostics';
import { IncomingFiles, type Delivery } from './incoming-files';
import { useTransfer } from './use-transfer';

export function isFileUrl(url: string): boolean {
  return url.startsWith('file://') || url.startsWith('content://');
}

/**
 * Watches for incoming files and offers to import each one. Mounted once, at
 * the root of the app.
 */
export function useIncomingFiles(handle: (uri: string) => Promise<Delivery>): void {
  const deliveries = useRef(new IncomingFiles());
  const initial = useRef(false);
  const latest = useRef(handle);
  useEffect(() => { latest.current = handle; }, [handle]);

  useEffect(() => {
    let cancelled = false;

    const offer = (url: string | null) => {
      if (cancelled || url === null || !isFileUrl(url)) {
        return;
      }
      void deliveries.current.offer(url, latest.current).catch(error => recordProblem('Incoming file', error));
    };

    void Linking.getInitialURL().then((url) => {
      if (cancelled || initial.current) return;
      initial.current = true;
      offer(url);
    });
    const subscription = Linking.addEventListener('url', (event) => offer(event.url));
    return () => {
      cancelled = true;
      subscription.remove();
    };
  }, []);
}

/** Convenience wrapper for the root layout: its own transfer hook, wired up. */
export function useIncomingFileImports(): void {
  const { handleIncoming } = useTransfer();
  const router = useRouter();

  // The router itself ignores file URLs (see src/app/+native-intent.ts), so
  // nothing navigates on its own; the dive list is where an import belongs, so
  // the app goes there.
  const handle = useCallback(
    async (uri: string) => {
      router.navigate('/dives');
      return handleIncoming(uri);
    },
    [handleIncoming, router]
  );

  useIncomingFiles(handle);
}

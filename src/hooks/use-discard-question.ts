// AI-generated (Claude)
// The question before a form with changes is left, by the back button, the swipe or the
// system's back.

import { usePreventRemove } from 'expo-router';
import { useState } from 'react';

import { confirm } from '@/lib/alerts';
import { t } from '@/i18n';

/**
 * Keeps the screen until the diver says that the changes may go. What it returns lets go of
 * the screen without asking, for a form that closes itself: call it right before leaving,
 * once the changes are saved or what they were made to is deleted.
 */
export function useDiscardQuestion({
  changed,
  saving,
  title = t('common.discardChanges'),
  message,
}: {
  /** The form says something else than when it was opened. */
  changed: boolean;
  /** Nothing is asked while the changes are being saved: the form closes when they are. */
  saving: boolean;
  title?: string;
  message?: string;
}): () => void {
  const [left, setLeft] = useState(false);
  const letGo = usePreventRemove((changed || saving) && !left, ({ repeat }) => {
    if (saving) {
      return;
    }
    confirm({
      title,
      message,
      action: t('common.discard'),
      keep: t('common.keepEditing'),
      destructive: true,
      onConfirm: () => {
        setLeft(true);
        repeat();
      },
    });
  });
  return () => {
    setLeft(true);
    letGo();
  };
}

// AI-generated (Claude)
// The alerts nearly every screen needs: something failed, "are you sure?", and "which?".
//
// In one place so that a failure says the same thing everywhere, down to what the core
// reported, and so that the haptics that go with them are not a thing to remember.

import { ActionSheetIOS, Alert, Platform } from 'react-native';

import { t } from '@/i18n';
import { operationFailed, warned } from '@/lib/haptics';
import { errorText } from '@/models/errors';

/** Says what did not work, and why. */
export function alertFailure(title: string, error: unknown): void {
  operationFailed();
  Alert.alert(title, errorText(error));
}

export type Question = {
  title: string;
  message?: string;
  /** The button that goes ahead. */
  action: string;
  /** The button that does not. "Cancel" unless said otherwise. */
  keep?: string;
  /** Drawn in red: what it does is not to be had back, or not easily. */
  destructive?: boolean;
  /** Without the warning haptic, for a question that only explains. */
  quiet?: boolean;
  onConfirm: () => void;
  onCancel?: () => void;
};

/** Asks before something happens. */
export function confirm({
  title,
  message,
  action,
  keep = t('common.cancel'),
  destructive = false,
  quiet = false,
  onConfirm,
  onCancel,
}: Question): void {
  if (!quiet) {
    warned();
  }
  Alert.alert(title, message, [
    { text: keep, style: 'cancel', onPress: onCancel },
    { text: action, style: destructive ? 'destructive' : 'default', onPress: onConfirm },
  ]);
}

/** The same, for whoever goes on from the answer: whether to go ahead. */
export function ask(question: Omit<Question, 'onConfirm' | 'onCancel'>): Promise<boolean> {
  return new Promise((resolve) =>
    confirm({ ...question, onConfirm: () => resolve(true), onCancel: () => resolve(false) }),
  );
}

/** Asks which of a few things to do. Android's alert has room for two of them and Cancel. */
export function choose(title: string, options: readonly { label: string; run: () => void }[]): void {
  const cancel = t('common.cancel');
  if (Platform.OS === 'ios') {
    ActionSheetIOS.showActionSheetWithOptions(
      {
        title,
        options: [...options.map((option) => option.label), cancel],
        cancelButtonIndex: options.length,
      },
      (index) => options[index]?.run(),
    );
    return;
  }
  Alert.alert(title, undefined, [
    ...options.map((option) => ({ text: option.label, onPress: option.run })),
    { text: cancel, style: 'cancel' },
  ]);
}

// AI-generated (Claude)
// The two alerts nearly every screen needs: something failed, and "are you sure?".
//
// In one place so that a failure says the same thing everywhere, down to what the core
// reported, and so that the haptics that go with them are not a thing to remember.

import { Alert } from 'react-native';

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

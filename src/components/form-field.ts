// AI-generated (Claude)
// What a text field of a form takes. iOS draws it with React Native's own field and Android
// with a Compose one, so this is what both do, and no more: a prop only one of them knows
// would be dropped by the other without a word.

import type { KeyboardTypeOptions } from 'react-native';

export type FormFieldProps = {
  label: string;
  /**
   * What VoiceOver says for the label, where it does not read well: "maximum depth in meters".
   * Not for TalkBack, which would say it in place of what is in the field; it has the label.
   */
  spokenLabel?: string;
  /** Shown under the field: what it is for, or what it accepts. */
  hint?: string;
  /**
   * Why the value is not accepted. Takes the place of the hint and is drawn in
   * the danger colour - a rejection and an explanation must not look alike.
   */
  error?: string;
  value: string;
  placeholder?: string;
  multiline?: boolean;
  autoFocus?: boolean;
  /** Hides what is typed. */
  secureTextEntry?: boolean;
  /** Which of a saved sign-in belongs here, for the device to offer it. */
  autofill?: 'username' | 'password';
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
  autoCorrect?: boolean;
  keyboardType?: KeyboardTypeOptions;
  /** A return key that says it ends the entry. */
  returnKeyType?: 'done';
  onChangeText: (text: string) => void;
  onBlur?: () => void;
  /** The return key was pressed. */
  onSubmit?: () => void;
};

// AI-generated (Claude)
// The form pieces the editors are built from, on Android: Compose outlined text
// fields, filter chips and icon buttons, with no card behind them, as Material forms
// have it. The iOS variant explains the layout; form.tsx. The editors stay React
// Native around these, since they hold charts, maps and autocomplete.
import { Host } from '@/components/material/host';
import {
  FilterChip,
  FlowRow,
  IconButton,
  OutlinedTextField,
  Row,
  Text as ComposeText,
  useMaterialColors,
  useNativeState,
  type TextFieldKeyboardType,
} from '@expo/ui/jetpack-compose';
import { fillMaxWidth, semantics, weight } from '@expo/ui/jetpack-compose/modifiers';
import { useEffect, useRef, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type KeyboardTypeOptions } from 'react-native';

import { M3Icon } from '@/components/material/icon';
import { SymbolView } from '@/components/symbol';
import { Spacing } from '@/constants/theme';
import { selectionChanged } from '@/lib/haptics';
import { t } from '@/i18n';

import type { FormFieldProps } from './form-field';

export type { FormFieldProps } from './form-field';
export { FormFieldRow } from './form-field-row';
export { fieldError } from './field-error';
export { FormValueRow } from './form-value-row';

export function FormSection({
  title,
  footer,
  children,
}: {
  title?: string;
  footer?: string;
  children: ReactNode;
}) {
  const palette = useMaterialColors();
  return (
    <View style={styles.section}>
      {title ? <Text style={[styles.sectionTitle, { color: palette.primary }]}>{title}</Text> : null}
      <View style={styles.fields}>{children}</View>
      {footer ? (
        <Text style={[styles.footer, { color: palette.onSurfaceVariant }]}>{footer}</Text>
      ) : null}
    </View>
  );
}

function keyboardType(type: KeyboardTypeOptions | undefined): TextFieldKeyboardType {
  switch (type) {
    case 'number-pad':
    case 'numeric':
      return 'number';
    case 'decimal-pad':
      return 'decimal';
    case 'email-address':
      return 'email';
    case 'phone-pad':
      return 'phone';
    case 'url':
      return 'uri';
    default:
      return 'text';
  }
}

export function FormField({
  label,
  hint,
  error,
  value,
  placeholder,
  multiline = false,
  autoFocus,
  secureTextEntry = false,
  autofill,
  autoCapitalize = 'sentences',
  autoCorrect = true,
  keyboardType: keyboard,
  returnKeyType,
  onChangeText,
  onBlur,
  onSubmit,
}: FormFieldProps) {
  const palette = useMaterialColors();
  const text = useNativeState(value);

  // The native field holds what is being typed. The form is told, and what it says
  // back must not rewrite a field that has moved on; only a change that came from
  // elsewhere, such as a suggestion or a filled-in cylinder, is written to it.
  const typed = useRef(value);
  useEffect(() => {
    if (value !== typed.current) {
      typed.current = value;
      text.set(value);
    }
  }, [text, value]);
  const note = error ?? hint;

  return (
    <Host matchContents={{ vertical: true }}>
      <OutlinedTextField
        value={text}
        autoFocus={autoFocus}
        isError={error !== undefined}
        singleLine={!multiline}
        minLines={multiline ? 3 : undefined}
        visualTransformation={secureTextEntry ? 'password' : 'none'}
        keyboardOptions={{
          capitalization: autoCapitalize,
          autoCorrectEnabled: autoCorrect,
          keyboardType: secureTextEntry ? 'password' : keyboardType(keyboard),
          imeAction: returnKeyType ?? (onSubmit ? 'done' : 'default'),
        }}
        keyboardActions={{ onDone: onSubmit }}
        onValueChange={(next) => {
          typed.current = next;
          onChangeText(next);
        }}
        onFocusChanged={(focused) => {
          if (!focused) {
            onBlur?.();
          }
        }}
        modifiers={[fillMaxWidth(), semantics({ contentType: autofill })]}>
        <OutlinedTextField.Label>
          <ComposeText>{label}</ComposeText>
        </OutlinedTextField.Label>
        {placeholder ? (
          <OutlinedTextField.Placeholder>
            <ComposeText color={palette.onSurfaceVariant}>{placeholder}</ComposeText>
          </OutlinedTextField.Placeholder>
        ) : null}
        {note ? (
          <OutlinedTextField.SupportingText>
            <ComposeText>{note}</ComposeText>
          </OutlinedTextField.SupportingText>
        ) : null}
      </OutlinedTextField>
    </Host>
  );
}

/** One of a few: filter chips, wrapping as needed. */
export function OptionField<T extends string | number>({
  options,
  value,
  onChange,
}: {
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <Host matchContents={{ vertical: true }}>
      <FlowRow horizontalArrangement={{ spacedBy: 8 }} modifiers={[fillMaxWidth()]}>
        {options.map((option) => (
          <FilterChip
            key={String(option.value)}
            selected={option.value === value}
            onClick={() => {
              selectionChanged();
              onChange(option.value);
            }}>
            <FilterChip.Label>
              <ComposeText>{option.label}</ComposeText>
            </FilterChip.Label>
          </FilterChip>
        ))}
      </FlowRow>
    </Host>
  );
}

/** A row that opens something else - a picker, a map, another screen. */
export function FormButtonRow({
  label,
  value,
  onPress,
  destructive = false,
}: {
  label: string;
  value?: string;
  onPress: () => void;
  destructive?: boolean;
}) {
  const palette = useMaterialColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      android_ripple={{ color: palette.secondaryContainer }}
      style={styles.buttonRow}>
      <Text style={[styles.rowLabel, { color: destructive ? palette.error : palette.onSurface }]}>
        {label}
      </Text>
      {value ? (
        <Text style={[styles.rowValue, { color: palette.onSurfaceVariant }]} numberOfLines={1}>
          {value}
        </Text>
      ) : null}
      {destructive ? null : (
        <SymbolView name="chevron.right" size={20} tintColor={palette.onSurfaceVariant} />
      )}
    </Pressable>
  );
}

/**
 * The 0-5 scale the core uses for `rating` and `visibility`. Tapping the star that is
 * already the value clears it, which is the only way back to the core's own 0.
 */
export function RatingField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
}) {
  const palette = useMaterialColors();
  return (
    <Host matchContents={{ vertical: true }}>
      <Row verticalAlignment="center" modifiers={[fillMaxWidth()]}>
        <ComposeText style={{ typography: 'bodyLarge' }} modifiers={[weight(1)]}>
          {label}
        </ComposeText>
        {[1, 2, 3, 4, 5].map((star) => (
          <IconButton
            key={star}
            onClick={() => {
              selectionChanged();
              onChange(value === star ? 0 : star);
            }}>
            <M3Icon
              symbol={star <= value ? 'star.fill' : 'star'}
              tint={star <= value ? palette.primary : palette.onSurfaceVariant}
              label={t('charts.starOf', { label, star })}
            />
          </IconButton>
        ))}
      </Row>
    </Host>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: Spacing.two,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '500',
  },
  fields: {
    gap: Spacing.three,
  },
  footer: {
    fontSize: 12,
  },
  buttonRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.three,
    minHeight: 48,
  },
  rowLabel: {
    flex: 1,
    fontSize: 16,
  },
  rowValue: {
    flexShrink: 1,
    fontSize: 14,
    textAlign: 'right',
  },
});

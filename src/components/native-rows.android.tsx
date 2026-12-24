// AI-generated (Claude)
// The rows of a native form on Android: Compose's own list items and controls in the layout
// Android's settings use. A section's rows sit in a tonal card, as they do there, with its
// title and footnote outside. iOS has native-rows.tsx, and what both take is in
// native-rows.types.ts.
//
// A row has to say whether it can be tapped, since the shapes alone do not:
// - a value is plain text, and nothing happens on it;
// - a row that does something is in the primary colour, or the error colour if it
//   destroys something, the way a text button is;
// - a row that leads elsewhere ends in a chevron; a choice, in a dropdown arrow; a
//   switch or stepper shows its control.
import {
  Box,
  Card,
  Column,
  DropdownMenu,
  DropdownMenuItem,
  FilledTonalIconButton,
  FlowRow,
  HorizontalDivider,
  LazyColumn,
  LinearProgressIndicator,
  ListItem,
  OutlinedButton,
  RNHostView,
  Row,
  SegmentedButton,
  SingleChoiceSegmentedButtonRow,
  Switch,
  Text,
  useMaterialColors,
} from '@expo/ui/jetpack-compose';
import {
  clickable,
  fillMaxWidth,
  height,
  padding,
  semantics,
  toggleable,
  weight,
} from '@expo/ui/jetpack-compose/modifiers';
import { Children, useState } from 'react';
import { View } from 'react-native';

import { useTheme } from '@/hooks/use-theme';
import { t } from '@/i18n';

import { Host } from './material/host';
import { M3Icon } from './material/icon';
import type {
  ActionRowProps,
  ButtonsRowProps,
  GaugeRowProps,
  HostedRowProps,
  MenuRowProps,
  NativeFormProps,
  NoteRowProps,
  NoticeRowProps,
  ReadoutRowProps,
  SectionProps,
  SegmentedRowProps,
  StepperRowProps,
  SwitchRowProps,
  Tone,
  ValueRowProps,
} from './native-rows.types';

export { WhenRow } from './material/when-rows';

/** A row takes the colour of the card it sits in. */
const ROW_COLORS = { containerColor: 'transparent' };

/** The card's margins and the padding inside it, 16 each, on both sides. */
const HOSTED_MARGINS = 64;

function useToneColor(tone: Tone | undefined) {
  const palette = useMaterialColors();
  const theme = useTheme();
  return tone && { danger: palette.error, caution: theme.warning, secondary: palette.onSurfaceVariant }[tone];
}

export function NativeForm({ children }: NativeFormProps) {
  const palette = useMaterialColors();
  return (
    <Host style={{ flex: 1, backgroundColor: palette.surface }}>
      <LazyColumn contentPadding={{ bottom: 24 }}>{children}</LazyColumn>
    </Host>
  );
}

/** Its children are items of the list it is in, so it scrolls and recycles as rows do. */
export function Section({ title, footer, children }: SectionProps) {
  const palette = useMaterialColors();
  return (
    <>
      {title ? (
        <Text
          color={palette.primary}
          style={{ typography: 'titleSmall' }}
          modifiers={[padding(32, 24, 32, 8)]}>
          {title}
        </Text>
      ) : (
        <Box modifiers={[height(16)]} />
      )}
      {Children.toArray(children).length > 0 ? (
        <Card
          colors={{ containerColor: palette.surfaceContainer }}
          modifiers={[padding(16, 0, 16, 0), fillMaxWidth()]}>
          <Column modifiers={[fillMaxWidth()]}>{children}</Column>
        </Card>
      ) : null}
      {footer ? (
        <Text
          color={palette.onSurfaceVariant}
          style={{ typography: 'bodySmall' }}
          modifiers={[padding(32, 8, 32, 8)]}>
          {footer}
        </Text>
      ) : null}
    </>
  );
}

export function ValueRow({ label, value, tone, inline = false, prominent = false }: ValueRowProps) {
  const color = useToneColor(tone);
  const figure = (
    <Text color={color} style={{ typography: prominent ? 'titleLarge' : 'bodyMedium' }}>
      {value}
    </Text>
  );
  return (
    // One phrase to TalkBack, as the row is to the eye.
    <ListItem
      colors={ROW_COLORS}
      modifiers={[semantics({ contentDescription: `${label}, ${value}` })]}>
      <ListItem.HeadlineContent>
        <Text color={color}>{label}</Text>
      </ListItem.HeadlineContent>
      {inline ? (
        <ListItem.TrailingContent>{figure}</ListItem.TrailingContent>
      ) : (
        <ListItem.SupportingContent>{figure}</ListItem.SupportingContent>
      )}
    </ListItem>
  );
}

export function ActionRow({
  label,
  detail,
  icon,
  onPress,
  disabled = false,
  destructive = false,
  opens = false,
  trailingIcon,
  prominent = false,
}: ActionRowProps) {
  const palette = useMaterialColors();
  const content = disabled
    ? `${palette.onSurface.slice(0, 7)}61`
    : destructive
      ? palette.error
      : opens
        ? palette.onSurface
        : palette.primary;
  return (
    <ListItem colors={ROW_COLORS} modifiers={disabled ? [] : [clickable(onPress)]}>
      {icon ? (
        <ListItem.LeadingContent>
          <M3Icon symbol={icon} tint={opens && !disabled ? palette.onSurfaceVariant : content} />
        </ListItem.LeadingContent>
      ) : null}
      <ListItem.HeadlineContent>
        <Text color={content} style={prominent ? { typography: 'titleMedium' } : undefined}>
          {label}
        </Text>
      </ListItem.HeadlineContent>
      {detail ? (
        <ListItem.SupportingContent>
          <Text>{detail}</Text>
        </ListItem.SupportingContent>
      ) : null}
      {trailingIcon || opens ? (
        <ListItem.TrailingContent>
          <M3Icon
            symbol={trailingIcon ?? 'chevron.right'}
            tint={trailingIcon ? content : palette.onSurfaceVariant}
          />
        </ListItem.TrailingContent>
      ) : null}
    </ListItem>
  );
}

export function SwitchRow({ label, value, onChange, disabled = false }: SwitchRowProps) {
  return (
    <ListItem
      colors={ROW_COLORS}
      modifiers={[toggleable(value, () => onChange(!value), { role: 'switch', enabled: !disabled })]}>
      <ListItem.HeadlineContent>
        <Text>{label}</Text>
      </ListItem.HeadlineContent>
      <ListItem.TrailingContent>
        <Switch value={value} enabled={!disabled} onCheckedChange={onChange} />
      </ListItem.TrailingContent>
    </ListItem>
  );
}

/**
 * Android has no stepper control; a slider would not land on an exact gradient factor or
 * surface pressure, so it is a tonal icon button either side of the end of the row.
 */
export function StepperRow({ label, value, min, max, step, onChange }: StepperRowProps) {
  return (
    <ListItem colors={ROW_COLORS}>
      <ListItem.HeadlineContent>
        <Text>{label}</Text>
      </ListItem.HeadlineContent>
      <ListItem.TrailingContent>
        <Row horizontalArrangement={{ spacedBy: 8 }}>
          <FilledTonalIconButton
            enabled={value > min}
            onClick={() => onChange(Math.max(min, value - step))}>
            <M3Icon name="remove" label={t('charts.decrease', { label })} />
          </FilledTonalIconButton>
          <FilledTonalIconButton
            enabled={value < max}
            onClick={() => onChange(Math.min(max, value + step))}>
            <M3Icon name="add" label={t('charts.increase', { label })} />
          </FilledTonalIconButton>
        </Row>
      </ListItem.TrailingContent>
    </ListItem>
  );
}

/** A segmented button row, full width. */
export function SegmentedRow<T extends string | number>({
  label,
  labelHidden = false,
  options,
  value,
  onChange,
}: SegmentedRowProps<T>) {
  const palette = useMaterialColors();
  return (
    <>
      {labelHidden ? null : (
        <Text
          color={palette.onSurfaceVariant}
          style={{ typography: 'bodyMedium' }}
          modifiers={[padding(16, 8, 16, 0)]}>
          {label}
        </Text>
      )}
      <Box modifiers={[fillMaxWidth(), padding(16, 8, 16, 8)]}>
        <SingleChoiceSegmentedButtonRow modifiers={[fillMaxWidth()]}>
          {options.map((option) => (
            <SegmentedButton
              key={String(option.value)}
              selected={option.value === value}
              onClick={() => onChange(option.value)}>
              <SegmentedButton.Label>
                <Text maxLines={1} overflow="ellipsis">
                  {option.label}
                </Text>
              </SegmentedButton.Label>
            </SegmentedButton>
          ))}
        </SingleChoiceSegmentedButtonRow>
      </Box>
    </>
  );
}

/** The current value under the label, the rest in a dropdown menu. */
export function MenuRow<T extends string | number | null>({
  label,
  value,
  shown,
  options,
  groups,
  onChange,
}: MenuRowProps<T>) {
  const palette = useMaterialColors();
  const [open, setOpen] = useState(false);
  const all = groups ?? [{ title: undefined, options }];
  const current =
    shown ?? all.flatMap((group) => group.options).find((option) => option.value === value)?.label;
  return (
    <DropdownMenu
      expanded={open}
      onDismissRequest={() => setOpen(false)}
      modifiers={[fillMaxWidth()]}>
      <DropdownMenu.Trigger>
        <ListItem
          colors={ROW_COLORS}
          modifiers={[
            clickable(() => setOpen(true)),
            semantics({ contentDescription: current ? `${label}, ${current}` : label }),
          ]}>
          <ListItem.HeadlineContent>
            <Text>{label}</Text>
          </ListItem.HeadlineContent>
          <ListItem.SupportingContent>
            <Text>{current ?? ''}</Text>
          </ListItem.SupportingContent>
          <ListItem.TrailingContent>
            <M3Icon name="arrow_drop_down" tint={palette.onSurfaceVariant} />
          </ListItem.TrailingContent>
        </ListItem>
      </DropdownMenu.Trigger>
      <DropdownMenu.Items>
        {all.map((group, index) => (
          <Column key={group.title ?? index}>
            {index > 0 ? <HorizontalDivider /> : null}
            {group.title ? (
              <Text
                color={palette.primary}
                style={{ typography: 'labelMedium' }}
                modifiers={[padding(12, 8, 12, 4)]}>
                {group.title}
              </Text>
            ) : null}
            {group.options.map((option) => (
              <DropdownMenuItem
                key={String(option.value)}
                onClick={() => {
                  setOpen(false);
                  onChange(option.value);
                }}>
                <DropdownMenuItem.Text>
                  <Text>{option.label}</Text>
                </DropdownMenuItem.Text>
                {option.value === value ? (
                  <DropdownMenuItem.TrailingIcon>
                    <M3Icon name="check" tint={palette.primary} />
                  </DropdownMenuItem.TrailingIcon>
                ) : null}
              </DropdownMenuItem>
            ))}
          </Column>
        ))}
      </DropdownMenu.Items>
    </DropdownMenu>
  );
}

export function NoteRow({ text, tone, small = false }: NoteRowProps) {
  const palette = useMaterialColors();
  const color = useToneColor(tone) ?? palette.onSurface;
  return (
    <Text
      color={color}
      style={{ typography: small ? 'bodySmall' : 'bodyMedium' }}
      modifiers={[padding(16, 8, 16, 8)]}>
      {text}
    </Text>
  );
}

export function NoticeRow({ text, tone }: NoticeRowProps) {
  const color = useToneColor(tone);
  return (
    <Row horizontalArrangement={{ spacedBy: 8 }} modifiers={[padding(16, 8, 16, 8)]}>
      <M3Icon symbol="exclamationmark.triangle" size={20} tint={color} />
      <Text color={color} style={{ typography: 'bodyMedium' }} modifiers={[weight(1)]}>
        {text}
      </Text>
    </Row>
  );
}

export function GaugeRow({ label, value, fraction, tone, lines }: GaugeRowProps) {
  const palette = useMaterialColors();
  const color = useToneColor(tone) ?? palette.primary;
  return (
    <Column
      verticalArrangement={{ spacedBy: 4 }}
      modifiers={[fillMaxWidth(), padding(16, 8, 16, 8)]}>
      <Row modifiers={[fillMaxWidth()]}>
        <Text style={{ typography: 'bodyLarge' }} modifiers={[weight(1)]}>
          {label}
        </Text>
        <Text color={palette.onSurfaceVariant} style={{ typography: 'bodyMedium' }}>
          {value}
        </Text>
      </Row>
      {fraction !== null ? (
        <LinearProgressIndicator
          progress={Math.min(1, fraction)}
          color={color}
          modifiers={[fillMaxWidth()]}
        />
      ) : null}
      {lines.map((line) => (
        <Text key={line} color={palette.onSurfaceVariant} style={{ typography: 'bodySmall' }}>
          {line}
        </Text>
      ))}
    </Column>
  );
}

export function ReadoutRow({ value, title, detail, tone }: ReadoutRowProps) {
  const palette = useMaterialColors();
  const color = useToneColor(tone) ?? palette.onSurface;
  return (
    <Column modifiers={[padding(16, 12, 16, 4)]}>
      <Text color={color} style={{ typography: 'displayMedium' }}>
        {value}
      </Text>
      <Text style={{ typography: 'titleMedium' }}>{title}</Text>
      <Text color={palette.onSurfaceVariant} style={{ typography: 'bodyMedium' }}>
        {detail}
      </Text>
    </Column>
  );
}

export function ButtonsRow({ buttons }: ButtonsRowProps) {
  return (
    <FlowRow horizontalArrangement={{ spacedBy: 8 }} modifiers={[padding(16, 4, 16, 8)]}>
      {buttons.map(({ key, label, onPress }) => (
        <OutlinedButton key={key} onClick={onPress}>
          <Text>{label}</Text>
        </OutlinedButton>
      ))}
    </FlowRow>
  );
}

export function HostedRow({ paneWidth, children }: HostedRowProps) {
  return (
    <Column modifiers={[padding(16, 8, 16, 8)]}>
      <RNHostView matchContents>
        <View style={{ width: paneWidth - HOSTED_MARGINS }}>{children}</View>
      </RNHostView>
    </Column>
  );
}

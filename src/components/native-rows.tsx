// AI-generated (Claude)
// The rows of a native form on iOS: a SwiftUI Form, so the grouping and the controls are the
// system's own. Android's are in native-rows.android.tsx, and what both take is in
// native-rows.types.ts.
import {
  Button,
  DatePicker,
  Form,
  Gauge,
  Host,
  HStack,
  Image,
  LabeledContent,
  Menu,
  Picker,
  RNHostView,
  Section as FormSection,
  Spacer,
  Stepper,
  Text,
  Toggle,
  VStack,
} from '@expo/ui/swift-ui';
import {
  accessibilityHidden,
  accessibilityLabel,
  accessibilityValue,
  buttonStyle,
  controlSize,
  disabled as isDisabled,
  font,
  foregroundStyle,
  frame,
  gaugeStyle,
  lineLimit,
  monospacedDigit,
  pickerStyle,
  tag,
  textSelection,
  tint,
} from '@expo/ui/swift-ui/modifiers';
import { PlatformColor, View } from 'react-native';

import { useTheme } from '@/hooks/use-theme';
import { decimals } from '@/i18n';
import { instantOf, wallClockOf } from '@/models/wall-clock';

import type {
  ActionRowProps,
  ButtonsRowProps,
  GaugeRowProps,
  HostedRowProps,
  MenuRowProps,
  NativeFormProps,
  NoteRowProps,
  NoticeRowProps,
  Option,
  ReadoutRowProps,
  SectionProps,
  SegmentedRowProps,
  StepperRowProps,
  SwitchRowProps,
  Tone,
  ValueRowProps,
  WhenRowProps,
} from './native-rows.types';

/** On a row in a Button, whose tint would colour all of it, as in dive-row-swift.tsx. */
const LABEL = PlatformColor('label');
const SECONDARY = { type: 'hierarchical', style: 'secondary' } as const;

/** The form's margins, 16 on each side, and a row's insets, 20 each. */
const HOSTED_MARGINS = 72;

function useToneColor(tone: Tone | undefined) {
  const theme = useTheme();
  return tone && { danger: theme.danger, caution: theme.warning, secondary: SECONDARY }[tone];
}

/** The same as a modifier, for a text that has its own colour without a tone. */
function useToneStyle(tone: Tone | undefined) {
  const color = useToneColor(tone);
  return color ? [foregroundStyle(color)] : [];
}

export function NativeForm({ children }: NativeFormProps) {
  return (
    <Host style={{ flex: 1 }}>
      <Form>{children}</Form>
    </Host>
  );
}

export function Section({ title, footer, children }: SectionProps) {
  return (
    <FormSection title={title} footer={footer ? <Text>{footer}</Text> : undefined}>
      {children}
    </FormSection>
  );
}

export function ValueRow({ label, value, tone, prominent, selectable }: ValueRowProps) {
  const color = useToneStyle(tone);
  return (
    <LabeledContent label={label} modifiers={color}>
      <Text
        modifiers={[
          // A figure must not jump about while a stepper changes it.
          monospacedDigit(),
          ...(prominent ? [font({ textStyle: 'title2', weight: 'bold', design: 'rounded' })] : []),
          ...(selectable ? [textSelection(true)] : []),
          ...color,
        ]}>
        {value}
      </Text>
    </LabeledContent>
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
  const theme = useTheme();
  const role = destructive ? 'destructive' : undefined;
  if (detail === undefined) {
    return (
      <Button label={label} systemImage={icon} role={role} onPress={onPress} modifiers={[isDisabled(disabled)]} />
    );
  }
  return (
    <Button role={role} onPress={onPress} modifiers={[isDisabled(disabled)]}>
      <HStack spacing={12} alignment="center" modifiers={[foregroundStyle(LABEL)]}>
        {icon ? (
          <Image
            systemName={icon}
            size={22}
            color={theme.accent}
            modifiers={[frame({ width: 30 }), accessibilityHidden()]}
          />
        ) : null}
        <VStack alignment="leading" spacing={3}>
          <Text modifiers={prominent ? [font({ textStyle: 'headline' })] : []}>{label}</Text>
          <Text
            modifiers={[
              font({ textStyle: prominent ? 'subheadline' : 'footnote' }),
              foregroundStyle(SECONDARY),
            ]}>
            {detail}
          </Text>
        </VStack>
        <Spacer />
        {trailingIcon ? (
          <Image systemName={trailingIcon} size={20} color={theme.accent} modifiers={[accessibilityHidden()]} />
        ) : null}
        {opens ? (
          <Image
            systemName="chevron.right"
            size={13}
            color={theme.textSecondary}
            modifiers={[accessibilityHidden()]}
          />
        ) : null}
      </HStack>
    </Button>
  );
}

export function SwitchRow({ label, value, onChange, disabled = false }: SwitchRowProps) {
  return <Toggle label={label} isOn={value} onIsOnChange={onChange} modifiers={[isDisabled(disabled)]} />;
}

export function StepperRow({ label, value, min, max, step, onChange }: StepperRowProps) {
  // The native stepper holds whole numbers, and would round a step of 0.05 bar to none at all.
  // So it is given hundredths where a step is a fraction.
  const scale = Number.isInteger(step) ? 1 : 100;
  const whole = (figure: number) => Math.round(figure * scale);
  return (
    <Stepper
      label={label}
      value={whole(value)}
      min={whole(min)}
      max={whole(max)}
      step={whole(step)}
      onValueChange={(next) => onChange(next / scale)}
      modifiers={[accessibilityValue(decimals(value))]}
    />
  );
}

/**
 * The options by their place, so that they can stand for any value. A current value that is not
 * one of them is an entry of its own at the top, without which the picker would show nothing.
 */
function OptionPicker<T>({
  look,
  label,
  options,
  value,
  shown,
  onChange,
}: {
  look: 'menu' | 'segmented';
  label: string;
  options: readonly Option<T>[];
  value: T;
  shown?: string;
  onChange: (value: T) => void;
}) {
  const selected = options.findIndex((option) => option.value === value);
  return (
    <Picker
      label={label}
      selection={selected}
      onSelectionChange={(index: number) => {
        if (index >= 0) {
          onChange(options[index].value);
        }
      }}
      modifiers={[pickerStyle(look)]}>
      {selected < 0 && shown ? <Text modifiers={[tag(selected)]}>{shown}</Text> : null}
      {options.map((option, index) => (
        <Text key={index} modifiers={[tag(index)]}>
          {option.label}
        </Text>
      ))}
    </Picker>
  );
}

export function SegmentedRow<T extends string | number>({
  label,
  options,
  value,
  onChange,
}: SegmentedRowProps<T>) {
  return <OptionPicker look="segmented" label={label} options={options} value={value} onChange={onChange} />;
}

export function MenuRow<T extends string | number | null>({
  label,
  value,
  shown,
  options,
  groups,
  onChange,
}: MenuRowProps<T>) {
  const theme = useTheme();
  if (options) {
    return (
      <OptionPicker look="menu" label={label} options={options} value={value} shown={shown} onChange={onChange} />
    );
  }
  // A picker's menu takes no sections, so this one is made of buttons.
  const current =
    shown ?? groups.flatMap((group) => group.options).find((option) => option.value === value)?.label;
  return (
    <HStack>
      <Text>{label}</Text>
      <Spacer />
      <Menu
        label={
          <HStack spacing={4}>
            <Text modifiers={[lineLimit(1), foregroundStyle(theme.accent)]}>{current}</Text>
            <Image
              systemName="chevron.up.chevron.down"
              modifiers={[font({ size: 13 }), foregroundStyle(theme.accent)]}
            />
          </HStack>
        }
        modifiers={[accessibilityLabel(label), accessibilityValue(current ?? '')]}>
        {groups.map((group, index) => (
          <FormSection key={group.title ?? index} title={group.title}>
            {group.options.map((option) => (
              <Button
                key={String(option.value)}
                label={option.label}
                systemImage={option.value === value ? 'checkmark' : undefined}
                onPress={() => onChange(option.value)}
              />
            ))}
          </FormSection>
        ))}
      </Menu>
    </HStack>
  );
}

export function NoteRow({ text, tone, small = false }: NoteRowProps) {
  const color = useToneStyle(tone);
  return (
    <Text modifiers={[monospacedDigit(), ...(small ? [font({ textStyle: 'footnote' })] : []), ...color]}>
      {text}
    </Text>
  );
}

export function NoticeRow({ text, tone }: NoticeRowProps) {
  const color = useToneStyle(tone);
  return (
    <HStack spacing={8} alignment="top" modifiers={color}>
      <Image systemName="exclamationmark.triangle.fill" size={18} />
      <Text>{text}</Text>
    </HStack>
  );
}

export function WhenRow({ label, value, onChange, range }: WhenRowProps) {
  const date = (when: number) => new Date(instantOf(when));
  return (
    <DatePicker
      title={label}
      selection={date(value)}
      displayedComponents={['date', 'hourAndMinute']}
      range={range ? { start: date(range.min), end: date(range.max) } : undefined}
      onDateChange={(chosen) => onChange(wallClockOf(chosen.getTime()))}
    />
  );
}

export function GaugeRow({ label, value, fraction, tone, lines }: GaugeRowProps) {
  const theme = useTheme();
  const color = useToneColor(tone) ?? theme.accent;
  return (
    <VStack alignment="leading" spacing={4}>
      <HStack>
        <Text>{label}</Text>
        <Spacer />
        <Text modifiers={[monospacedDigit(), foregroundStyle(SECONDARY)]}>{value}</Text>
      </HStack>
      {fraction !== null ? (
        <Gauge
          value={Math.min(1, fraction)}
          modifiers={[
            gaugeStyle('linearCapacity'),
            tint(color),
            accessibilityLabel(`${label}: ${value}`),
          ]}
        />
      ) : null}
      {lines.map((line) => (
        <Text key={line} modifiers={[font({ textStyle: 'footnote' }), foregroundStyle(SECONDARY)]}>
          {line}
        </Text>
      ))}
    </VStack>
  );
}

export function ReadoutRow({ value, title, detail, tone, spoken }: ReadoutRowProps) {
  const color = useToneStyle(tone);
  return (
    <VStack alignment="leading" spacing={2} modifiers={[accessibilityLabel(spoken)]}>
      <Text modifiers={[font({ size: 56, weight: 'bold', design: 'rounded' }), monospacedDigit(), ...color]}>
        {value}
      </Text>
      <Text modifiers={[font({ textStyle: 'headline' }), monospacedDigit()]}>{title}</Text>
      <Text modifiers={[font({ textStyle: 'subheadline' }), foregroundStyle(SECONDARY)]}>{detail}</Text>
    </VStack>
  );
}

export function ButtonsRow({ buttons }: ButtonsRowProps) {
  return (
    <HStack spacing={8}>
      {buttons.map(({ key, label, onPress }) => (
        <Button key={key} label={label} onPress={onPress} modifiers={[buttonStyle('bordered'), controlSize('small')]} />
      ))}
    </HStack>
  );
}

export function HostedRow({ paneWidth, children }: HostedRowProps) {
  return (
    <RNHostView matchContents>
      <View style={{ width: paneWidth - HOSTED_MARGINS }}>{children}</View>
    </RNHostView>
  );
}

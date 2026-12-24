// AI-generated (Claude)
// The rows a native form is made of. native-rows.tsx draws them in SwiftUI and
// native-rows.android.tsx in Compose, so that a screen is written once. Where the platforms do
// something different with the same row, it says so here.

import type { ReactNode } from 'react';

import type { SFSymbol } from '@/constants/symbols';

/** What a colour means. Each platform has its own red, orange and grey for it. */
export type Tone = Alarm | 'secondary';
export type Alarm = 'danger' | 'caution';

export type Option<T> = { value: T; readonly label: string };

/** A whole screen of sections, scrolling. */
export type NativeFormProps = { children: ReactNode };

export type SectionProps = {
  title?: string;
  /** What stands under the section. */
  footer?: string | null;
  children?: ReactNode;
};

/** A label and what it is, which cannot be changed here. */
export type ValueRowProps = {
  label: string;
  value: string;
  /** Colours the row, for a figure past a limit. */
  tone?: Tone;
  /**
   * For a short figure: Android has it at the end of the row, as iOS has every value. Without
   * it the value goes under the label there, where an address or a date has room.
   */
  inline?: boolean;
  /** The figure its section is about, set larger. */
  prominent?: boolean;
  /** iOS lets the value be selected and copied. A Compose list item cannot. */
  selectable?: boolean;
};

/** Does something when tapped. */
export type ActionRowProps = {
  label: string;
  /** A second line, under the label. */
  detail?: string;
  icon?: SFSymbol;
  onPress: () => void;
  disabled?: boolean;
  destructive?: boolean;
  /**
   * Leads to another screen, and ends in a chevron. On iOS only a row with a `detail` does:
   * one without is a plain button of the form.
   */
  opens?: boolean;
  /** What a tap does with the thing the row names, drawn at its end. */
  trailingIcon?: SFSymbol;
  /** The label is a name, and heavier than its detail. */
  prominent?: boolean;
};

export type SwitchRowProps = {
  label: string;
  value: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
};

/** A number moved a step at a time. */
export type StepperRowProps = {
  /** With the value in it: neither platform shows the number by itself. */
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
};

/** One of a few, all in view. */
export type SegmentedRowProps<T extends string | number> = {
  /** iOS only speaks it, and shows none. */
  label: string;
  /** The section's title says it already, so Android does not write it over the segments. */
  labelHidden?: boolean;
  options: readonly Option<T>[];
  value: T;
  onChange: (value: T) => void;
};

/** One of many, in a menu. */
export type MenuRowProps<T extends string | number | null> = {
  label: string;
  value: T;
  /** The words for the current value, for one that may not be among the options. */
  shown?: string;
  onChange: (value: T) => void;
} & (
  | { options: readonly Option<T>[]; groups?: undefined }
  | {
      /** Under headings, for a long menu. */
      groups: readonly { title?: string; options: readonly Option<T>[] }[];
      options?: undefined;
    }
);

/** Text of the screen's own among the rows. */
export type NoteRowProps = {
  text: string;
  tone?: Tone;
  /** For an aside, or a whole paragraph. */
  small?: boolean;
};

/** A note that must not be missed, behind a warning sign. */
export type NoticeRowProps = { text: string; tone: Alarm };

/** A date and a time. iOS has one row for both, Android one for each. */
export type WhenRowProps = {
  /** iOS. */
  label: string;
  /** Android. */
  dateLabel: string;
  timeLabel: string;
  /** Seconds, local wall clock as if UTC, like every `when` (models/wall-clock.ts). */
  value: number;
  onChange: (when: number) => void;
  /** What can be chosen, both ends included. */
  range?: { min: number; max: number };
};

/** How much of something is used. */
export type GaugeRowProps = {
  label: string;
  value: string;
  /** Of 1. More is drawn as full; null draws no gauge. */
  fraction: number | null;
  tone?: Alarm;
  /** Smaller, under the gauge. */
  lines: readonly string[];
};

/** The one figure a screen is about. */
export type ReadoutRowProps = {
  value: string;
  title: string;
  detail: string;
  tone?: Alarm;
  /** The three as one sentence, for VoiceOver. */
  spoken: string;
};

/** Small buttons beside each other. */
export type ButtonsRowProps = {
  buttons: readonly { key: string | number; label: string; onPress: () => void }[];
};

/** A React Native view among the rows, such as a chart. */
export type HostedRowProps = {
  /**
   * The width of what the form fills. A row gives a hosted view no width, so it is worked out
   * from this, less the margins of the form.
   */
  paneWidth: number;
  children: ReactNode;
};

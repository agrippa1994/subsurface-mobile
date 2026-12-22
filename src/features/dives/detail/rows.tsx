// AI-generated (Claude)
// The grouped-list look of the dive detail: titled cards of separated rows.

import { SymbolView, type SymbolViewProps } from '@/components/symbol';
import { Children, Fragment, isValidElement } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/i18n';

/**
 * A titled card. Rows are separated by hairlines the way a grouped list draws
 * them; `inset` is for content that is not rows (the profile), which gets
 * padding on every side instead.
 */
export function Section({
  title,
  footer,
  inset = false,
  action,
  children,
}: {
  title: string;
  footer?: string;
  inset?: boolean;
  /** At the far end of the title line. */
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  const theme = useTheme();
  const rows = Children.toArray(children).filter(isValidElement);
  return (
    <View style={styles.section}>
      <View style={styles.sectionTitleLine}>
        <Text style={[styles.sectionTitle, { color: theme.textSecondary }]}>{title}</Text>
        {action}
      </View>
      <View
        style={[
          styles.card,
          inset ? styles.cardInset : null,
          { backgroundColor: theme.backgroundElement },
        ]}
      >
        {inset
          ? children
          : rows.map((child, index) => (
              <Fragment key={child.key ?? index}>
                {index > 0 ? (
                  <View style={[styles.separator, { backgroundColor: theme.separator }]} />
                ) : null}
                {child}
              </Fragment>
            ))}
      </View>
      {footer ? (
        <Text style={[styles.sectionFooter, { color: theme.textSecondary }]}>{footer}</Text>
      ) : null}
    </View>
  );
}

/**
 * Label and value as one announcement. The dash the screen uses for a field the
 * dive does not carry is a visual placeholder; VoiceOver says what it means.
 */
export function spoken(label: string, value: string): string {
  const text = value.trim() === '-' ? t('dive.notRecorded') : value.replace(/\n/g, ', ');
  return `${label}, ${text}`;
}

export function Row({
  label,
  value,
  emphasized = false,
}: {
  label: string;
  value: string;
  emphasized?: boolean;
}) {
  const theme = useTheme();
  return (
    <View style={styles.row} accessible accessibilityLabel={spoken(label, value)}>
      <Text style={[styles.label, { color: theme.text }, emphasized ? styles.strong : null]}>
        {label}
      </Text>
      <Text
        selectable
        style={[styles.value, { color: theme.textSecondary }, emphasized ? styles.strong : null]}
      >
        {value}
      </Text>
    </View>
  );
}

/** A 1-5 value as stars, the same scale the editor's RatingField sets. */
export function StarRow({ label, value }: { label: string; value: number }) {
  const theme = useTheme();
  const filled = Math.round(value);
  return (
    <View style={styles.row} accessible accessibilityLabel={t('dive.stars', { label, filled })}>
      <Text style={[styles.label, { color: theme.text }]}>{label}</Text>
      <View style={styles.stars}>
        {[1, 2, 3, 4, 5].map((star) => (
          <SymbolView
            key={star}
            name={star <= filled ? 'star.fill' : 'star'}
            size={15}
            tintColor={star <= filled ? theme.accent : theme.textSecondary}
          />
        ))}
      </View>
    </View>
  );
}

export function TagsRow({ tags }: { tags: readonly string[] }) {
  const theme = useTheme();
  return (
    <View style={styles.row} accessible accessibilityLabel={`${t('dive.field.tags')}, ${tags.join(', ')}`}>
      <Text style={[styles.label, { color: theme.text }]}>{t('dive.field.tags')}</Text>
      <View style={styles.tags}>
        {tags.map((tag) => (
          <View key={tag} style={[styles.tag, { backgroundColor: theme.backgroundSelected }]}>
            <Text style={[styles.tagText, { color: theme.text }]}>{tag}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

/**
 * A row that does something: an icon, a title, an optional explanation under
 * it. Forwards the press props so it can sit inside a `Link asChild`.
 */
export function ActionRow({
  symbol,
  label,
  detail,
  trailing,
  chevron = false,
  disabled = false,
  ...pressable
}: {
  symbol: SymbolViewProps['name'];
  label: string;
  detail?: string;
  trailing?: string;
  chevron?: boolean;
  disabled?: boolean;
} & Omit<React.ComponentProps<typeof Pressable>, 'children' | 'style'>) {
  const theme = useTheme();
  const tint = disabled ? theme.textSecondary : theme.accent;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint={detail}
      accessibilityState={{ disabled }}
      disabled={disabled}
      {...pressable}
      style={({ pressed }) => [
        styles.row,
        styles.actionRow,
        pressed ? { backgroundColor: theme.backgroundSelected } : null,
      ]}
    >
      <SymbolView name={symbol} size={20} tintColor={tint} style={styles.actionIcon} />
      <View style={styles.actionText}>
        <Text style={[styles.label, { color: tint }]}>{label}</Text>
        {detail ? (
          <Text style={[styles.detail, { color: theme.textSecondary }]}>{detail}</Text>
        ) : null}
      </View>
      {trailing ? <Text style={{ color: theme.text }}>{trailing}</Text> : null}
      {chevron ? (
        <SymbolView name="chevron.right" size={13} tintColor={theme.textSecondary} />
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: Spacing.two,
  },
  sectionTitleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.three,
  },
  sectionTitle: {
    fontSize: 13,
    // Android's section titles are in sentence case, as its settings have them.
    textTransform: Platform.OS === 'ios' ? 'uppercase' : 'none',
  },
  sectionFooter: {
    fontSize: 13,
    paddingHorizontal: Spacing.three,
  },
  card: {
    borderRadius: Spacing.three,
    overflow: 'hidden',
  },
  cardInset: {
    padding: Spacing.three,
  },
  separator: {
    height: StyleSheet.hairlineWidth,
    marginLeft: Spacing.three,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.three,
    minHeight: 44,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two + Spacing.one,
  },
  label: {
    fontSize: 17,
  },
  value: {
    flexShrink: 1,
    fontSize: 17,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
  strong: {
    fontWeight: '600',
  },
  detail: {
    fontSize: 13,
  },
  stars: {
    flexDirection: 'row',
    gap: Spacing.half,
  },
  tags: {
    flexShrink: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
    gap: Spacing.one,
  },
  tag: {
    borderRadius: Spacing.three,
    paddingHorizontal: Spacing.two + Spacing.half,
    paddingVertical: Spacing.half,
  },
  tagText: {
    fontSize: 13,
  },
  actionRow: {
    justifyContent: 'flex-start',
  },
  actionIcon: {
    width: 24,
    height: 24,
  },
  actionText: {
    flex: 1,
    gap: Spacing.half,
  },
});

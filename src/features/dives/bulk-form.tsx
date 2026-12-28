// AI-generated (Claude)
import { useState, useMemo, type ReactNode } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import type { EquipmentBook } from '@/lib/equipment-book';
import type { DiveSite, DiveSummary } from '@/models';
import { t } from '@/i18n';
import { useTheme } from '@/hooks/use-theme';
import { availableTags, toggleGear, type Draft } from '@/models/bulk-edit';
import type { BulkField } from '@/models/bulk-review';
import { searchSites } from '@/models/site-list';
import { CheckRow } from '@/components/check-row';
import { SymbolView } from '@/components/symbol';
import type { SFSymbol } from '@/constants/symbols';
import { FormSection as Section, FormField as Field, RatingField } from '@/components/form';
import { NameField } from '@/components/name-field';
import { SuggestField, SuggestionChips } from '@/components/suggest-field';
import { TextButton } from '@/components/text-button';
import {
  harvestNames,
  harvestSuits,
  harvestTags,
  suggestNames,
  applySuggestion,
} from '@/models/dive-edit';

/** What each field is called, in the form and in the review of what it does. */
export function fieldLabels(): Record<BulkField, string> {
  return {
    buddy: t('dive.field.buddy'),
    diveguide: t('dive.field.divemaster'),
    suit: t('dive.field.suit'),
    rating: t('dive.field.rating'),
    siteUuid: t('bulk.site'),
    addTags: t('bulk.addTags'),
    removeTags: t('bulk.removeTags'),
    addGear: t('bulk.addGear'),
    removeGear: t('bulk.removeGear'),
    number: t('bulk.number'),
    when: t('bulk.time'),
  };
}

function EditRow({
  icon,
  label,
  value,
  changed,
  children,
  onExpand,
}: {
  onExpand?: () => void;
  icon: SFSymbol;
  label: string;
  value: string;
  changed: boolean;
  children: ReactNode;
}) {
  const theme = useTheme();
  const [expanded, setExpanded] = useState(false);
  return (
    <View style={{ gap: expanded ? 12 : 0 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        accessibilityLabel={[label, value, changed ? t('bulk.edited') : '']
          .filter(Boolean)
          .join(', ')}
        onPress={() => {
          if (!expanded) onExpand?.();
          setExpanded(!expanded);
        }}
        style={({ pressed }) => ({
          minHeight: 46,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
          opacity: pressed ? 0.6 : 1,
        })}
      >
        <SymbolView
          name={changed ? 'checkmark.circle.fill' : icon}
          size={21}
          tintColor={theme.action}
        />
        <Text style={{ color: theme.text, fontSize: 17, flexShrink: 1 }}>{label}</Text>
        <Text
          numberOfLines={2}
          style={{
            flex: 1,
            textAlign: 'right',
            fontSize: 15,
            color: changed ? theme.action : theme.textSecondary,
          }}
        >
          {value}
        </Text>
        <View style={{ transform: [{ rotate: expanded ? '90deg' : '0deg' }] }}>
          <SymbolView name="chevron.right" size={14} tintColor={theme.textSecondary} />
        </View>
      </Pressable>
      {expanded && (
        <View style={{ gap: 12, borderTopWidth: 1, borderColor: theme.separator, paddingTop: 12 }}>
          {children}
        </View>
      )}
    </View>
  );
}

export function BulkForm({
  all,
  selected,
  draft,
  set,
  book,
  sites,
  siteLabels,
  gearLabels,
  loadGear,
}: {
  loadGear: () => void;
  all: DiveSummary[];
  selected: DiveSummary[];
  draft: Draft;
  set: (draft: Draft) => void;
  book: EquipmentBook | undefined;
  sites: readonly DiveSite[];
  siteLabels: ReadonlyMap<number, string>;
  gearLabels: ReadonlyMap<string, string>;
}) {
  const theme = useTheme();
  const names = useMemo(() => harvestNames(all), [all]);
  const suits = useMemo(() => harvestSuits(all), [all]);
  const knownTags = useMemo(() => harvestTags(all), [all]);
  const selectedTags = useMemo(() => harvestTags(selected), [selected]);
  const [limit, setLimit] = useState(15);
  const [filter, search] = useState('');
  const matchingSites = searchSites(sites, filter);
  const keep = t('bulk.keep'),
    clear = t('bulk.clear');
  const labels = fieldLabels();
  const toggle = (ids: string[]) => {
    if (book) set({ ...draft, gear: toggleGear(draft.gear, book.revision, ids) });
  };
  const siteName = (id: number) => siteLabels.get(id) || '—';
  const mixed = t('bulk.mixed');
  const current = (key: 'buddy' | 'suit' | 'diveguide' | 'rating' | 'siteUuid') => {
    const first = selected[0][key];
    return selected.every((d) => d[key] === first)
      ? key === 'siteUuid'
        ? siteName(selected[0].siteUuid)
        : String(first || '—')
      : mixed;
  };
  const gearCount = Object.keys(draft.gear?.actions ?? {}).length;
  const reset = (key: 'buddy' | 'suit' | 'diveguide' | 'rating' | 'siteUuid') => {
    const changed = draft[key] !== undefined;
    return (
      <TextButton
        label={changed ? t('bulk.original') : clear}
        onPress={() =>
          set({
            ...draft,
            [key]: changed ? undefined : key === 'rating' || key === 'siteUuid' ? 0 : '',
          })
        }
      />
    );
  };
  const textField = (key: 'buddy' | 'diveguide' | 'suit') => {
    const Input = key === 'suit' ? SuggestField : NameField;
    return (
      <View key={key} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Input
            label={labels[key]}
            value={draft[key] ?? ''}
            corpus={key === 'suit' ? suits : names}
            placeholder={draft[key] === '' ? t('bulk.clearing') : current(key)}
            onChange={(value) => set({ ...draft, [key]: value.trim() ? value : undefined })}
          />
        </View>
        {reset(key)}
      </View>
    );
  };
  const tagField = (key: 'add' | 'remove') => {
    const value = draft[key] ?? '';
    const choices = availableTags(key === 'add' ? knownTags : selectedTags, draft);
    const typing = value.slice(value.lastIndexOf(',') + 1).trim();
    const label = key === 'add' ? t('bulk.addTags') : t('bulk.removeTags');
    return (
      <View style={{ gap: 8 }}>
        <Field
          label={label}
          value={value}
          autoCapitalize="none"
          autoCorrect={false}
          onChangeText={(v) => set({ ...draft, [key]: v })}
        />
        <SuggestionChips
          suggestions={typing ? suggestNames(value, choices, 6) : choices.slice(0, 6)}
          onSelect={(tag) => set({ ...draft, [key]: applySuggestion(value, tag) })}
        />
      </View>
    );
  };
  return (
    <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled">
      <View style={{ gap: 22, paddingBottom: 24 }}>
        <View style={{ gap: 6 }}>
          <Text
            accessibilityRole="header"
            style={{ fontSize: 26, fontWeight: '700', color: theme.text }}
          >
            {t('bulk.title')}
          </Text>
          <Text style={{ fontSize: 15, color: theme.textSecondary }}>{t('bulk.hint')}</Text>
        </View>
        <Section title={t('bulk.details')}>
          <EditRow
            icon="mappin"
            label={labels.siteUuid}
            changed={draft.siteUuid !== undefined}
            value={
              draft.siteUuid === undefined
                ? current('siteUuid')
                : draft.siteUuid === 0
                  ? clear
                  : siteName(draft.siteUuid)
            }
          >
            <Field label={t('bulk.search')} value={filter} onChangeText={search} />
            {matchingSites.slice(0, limit).map((s) => (
              <CheckRow
                key={s.uuid}
                single
                title={siteName(s.uuid)}
                checked={draft.siteUuid === s.uuid}
                onPress={() => set({ ...draft, siteUuid: s.uuid })}
              />
            ))}
            {matchingSites.length > limit && (
              <TextButton label={t('bulk.more')} onPress={() => setLimit(limit + 15)} />
            )}
            {!matchingSites.length && (
              <Text style={{ color: theme.textSecondary }}>{t('bulk.none')}</Text>
            )}
            {reset('siteUuid')}
          </EditRow>
        </Section>
        <Section title={t('diveForm.people')} footer={t('diveForm.separateNames')}>
          {textField('buddy')}
          {textField('diveguide')}
        </Section>
        <Section title={t('diveForm.conditions')}>
          <RatingField
            label={labels.rating}
            value={draft.rating ?? (current('rating') === mixed ? 0 : selected[0].rating)}
            onChange={(rating) => set({ ...draft, rating })}
          />
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <Text style={{ color: theme.textSecondary, flex: 1 }}>
              {draft.rating === undefined
                ? current('rating')
                : draft.rating === 0
                  ? t('bulk.clearing')
                  : draft.rating + ' / 5'}
            </Text>
            {reset('rating')}
          </View>
          {textField('suit')}
        </Section>
        <Section title={t('dive.field.tags')} footer={t('bulk.tagHint')}>
          {tagField('add')}
          {tagField('remove')}
        </Section>
        <Section>
          <EditRow
            icon="bag.fill"
            onExpand={loadGear}
            label={t('bulk.equipment')}
            changed={!!gearCount}
            value={gearCount ? String(gearCount) : keep}
          >
            <Text style={{ color: theme.textSecondary }}>
              {book?.items.length ? t('bulk.gearHint') : t('bulk.noGear')}
            </Text>
            {book?.configurations.map((c) => (
              <TextButton
                key={c.id}
                label={t('gear.configurations') + ' · ' + c.name}
                onPress={() => toggle(c.itemIds)}
              />
            ))}
            {book?.items.map((i) => (
              <TextButton
                key={i.id}
                label={gearLabels.get(i.id) ?? i.name}
                value={
                  draft.gear?.actions[i.id] === 'add'
                    ? t('bulk.add')
                    : draft.gear?.actions[i.id] === 'remove'
                      ? t('common.remove')
                      : keep
                }
                onPress={() => toggle([i.id])}
              />
            ))}
          </EditRow>
        </Section>
        <Section title={t('bulk.timing')}>
          <EditRow
            icon="clock"
            label={labels.when}
            changed={!!draft.minutes}
            value={draft.minutes ? draft.minutes + ' min' : keep}
          >
            <Field
              label={t('bulk.offset')}
              value={draft.minutes ?? ''}
              onChangeText={(minutes) => set({ ...draft, minutes })}
            />
          </EditRow>
          <EditRow
            icon="list.bullet"
            label={t('bulk.renumber')}
            changed={!!draft.first}
            value={draft.first ? '#' + draft.first : keep}
          >
            <Field
              label={t('bulk.firstLabel')}
              keyboardType="number-pad"
              value={draft.first ?? ''}
              onChangeText={(first) => set({ ...draft, first })}
            />
          </EditRow>
        </Section>
      </View>
    </ScrollView>
  );
}

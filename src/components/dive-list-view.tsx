// AI-generated (Claude)
// The dive list, iOS variant: a real SwiftUI List, one Section per trip.
//
// Every row leads with the dive number in a fixed-width badge, so the numbers
// line up down the list and never get truncated away with a long site name.
// Depth and duration sit stacked on the trailing edge for the same reason.
//
// Rows are Buttons in the List's default style rather than tap gestures, so
// the whole cell is the tap target and they get the system's row highlight and
// accessibility behaviour for free. That style tints its label with the
// accent colour, so the row content sets the system label colour. Swiping a
// row from the trailing edge offers Delete; the screen confirms before anything
// is removed, so the button has no destructive role - that role makes SwiftUI
// animate the row away before the user has answered. Swiping from the leading
// edge, or a long press, offers the trip actions, and a trip's section header
// leads to the trip. A long press also offers a merge with a neighbouring dive,
// when the core would do one; the screen confirms first. Everything shown comes from the presentation model in src/models/dive-list.ts - no formatting
// decisions are made here.
//
// Only what is near the visible part exists, so a log of thousands of dives costs what a
// screenful does: List.ForEach recycles the rows of a section, so a row must keep no
// state, and sections are mounted as the list is scrolled towards them.
//
// The loading skeleton is the same List drawn over stand-in rows with SwiftUI's
// placeholder redaction, so it has the exact shape of the list it stands for.
import {
  Button,
  ContextMenu,
  Divider,
  Host,
  HStack,
  Image,
  List,
  Section,
  SwipeActions,
  Text,
  VStack,
} from '@expo/ui/swift-ui';
import {
  accessibilityAddTraits,
  accessibilityHidden,
  accessibilityHint,
  accessibilityLabel,
  buttonStyle,
  disabled,
  font,
  foregroundStyle,
  listRowBackground,
  listStyle,
  onAppear,
  redacted,
  tint,
} from '@expo/ui/swift-ui/modifiers';
import { useState, type ComponentProps , ReactNode } from 'react';
import { PlatformColor } from 'react-native';

import { DiveRowContent } from '@/components/dive-row-swift';
import type { DiveSummary , Units } from '@/models';
import { sectionSubtitle, skeletonRows, toDiveRow } from '@/models/dive-list';
import { t } from '@/i18n';
import type { DiveTripSection } from '@/models/dive-list';
import type { MergeAction } from '@/models/dive-merge';
import type { TripAction } from '@/models/trips';

export type DiveListViewProps = {
  sections: DiveTripSection[];
  units: Units;
  onSelectDive: (id: number) => void;
  /** Asks to delete a dive. The screen confirms; the list only reports the gesture. */
  onDeleteDive: (dive: DiveSummary) => void;
  /** While searching: how many dives match, shown above the sections. */
  resultsText?: string;
  onOpenTrip: (tripId: number) => void;
  /** The trip actions a dive offers (models/trips.ts). */
  tripActions: (dive: DiveSummary) => TripAction[];
  onTripAction: (dive: DiveSummary, action: TripAction) => void;
  /** Null outside selection mode. While selecting, a tap marks a dive. */
  selectedIds: ReadonlySet<number> | null;
  onToggleDive: (id: number) => void;
  onStartSelecting: (id: number) => void;
  /** The merges a dive offers (models/dive-merge.ts). The screen confirms. */
  mergeActions: (dive: DiveSummary) => MergeAction[];
  onMergeAction: (dive: DiveSummary, action: MergeAction) => void;
  /**
   * In a sidebar: the dive open beside the list, or null with none open. Absent
   * when a dive opens on top of the list instead.
   */
  openDiveId?: number | null;
  /**
   * Shown above the first section: the surface GF card. Built by the screen with
   * the same platform's components as this list (a SwiftUI Section on iOS, a
   * Compose item on Android), so the list only places it.
   */
  header?: ReactNode;
};

const ACCENT = '#007AFF';
const DESTRUCTIVE = '#FF3B30';
const OPEN_ROW = '#007AFF33';
const LABEL = PlatformColor('label');
/** What a row without stars measures; only sizes rows not yet drawn. */
const ROW_HEIGHT = 72;
/**
 * Rows drawn ahead of the visible ones. Every section keeps this many ready, on
 * screen or not, and a log can have hundreds of trips: the default of 10 would
 * draw most of such a log at once.
 */
const OVERSCAN = 3;
/**
 * Sections mounted at first, and with each step further down. List.ForEach saves the
 * rows of a long section, not those of hundreds of short ones.
 */
const SECTION_PAGE = 20;
const diveKey = (dive: DiveSummary) => String(dive.id);
const SECONDARY = { type: 'hierarchical', style: 'secondary' } as const;

function SectionHeader({
  title,
  subtitle,
  chevron = false,
  modifiers,
}: {
  title: string;
  subtitle: string;
  chevron?: boolean;
  modifiers?: ComponentProps<typeof VStack>['modifiers'];
}) {
  return (
    <VStack spacing={2} alignment="leading" modifiers={modifiers}>
      <HStack spacing={4} modifiers={[foregroundStyle(LABEL)]}>
        <Text modifiers={[font({ textStyle: 'headline' })]}>{title}</Text>
        {chevron ? <Image systemName="chevron.right" size={12} color="#8E8E93" /> : null}
      </HStack>
      <Text modifiers={[font({ textStyle: 'caption' }), foregroundStyle(SECONDARY)]}>{subtitle}</Text>
    </VStack>
  );
}

export function DiveListView({
  sections,
  units,
  onSelectDive,
  onDeleteDive,
  resultsText,
  onOpenTrip,
  tripActions,
  onTripAction,
  selectedIds,
  onToggleDive,
  onStartSelecting,
  mergeActions,
  onMergeAction,
  openDiveId,
  header,
}: DiveListViewProps) {
  const inSidebar = openDiveId !== undefined;
  const [mounted, setMounted] = useState(SECTION_PAGE);
  // On each header of the last half page rather than one: a fast scroll skips some.
  const mountMore = (index: number) =>
    index >= mounted - SECTION_PAGE / 2 && mounted < sections.length
      ? [onAppear(() => setMounted(mounted + SECTION_PAGE))]
      : [];

  const renderDive = ({ item: dive }: { item: DiveSummary }) => {
    const row = toDiveRow(dive, units);
    if (selectedIds) {
      const selected = selectedIds.has(dive.id);
      return (
        <Button
          onPress={() => onToggleDive(dive.id)}
          modifiers={[
            accessibilityLabel(row.accessibilityLabel),
            ...(selected ? [accessibilityAddTraits(['isSelected'])] : []),
          ]}>
          <DiveRowContent row={row} selected={selected} />
        </Button>
      );
    }
    const actions = tripActions(dive);
    const merges = mergeActions(dive);
    const swipe = actions.find((action) => action.kind === 'remove') ??
      actions.find((action) => action.kind === 'pick');
    return (
      <SwipeActions>
        <ContextMenu>
          <ContextMenu.Items>
            {actions.map((action) => (
              <Button
                key={`${action.kind}-${action.label}`}
                label={`${action.label}${action.kind === 'pick' ? '...' : ''}`}
                systemImage={action.symbol}
                onPress={() => onTripAction(dive, action)}
              />
            ))}
            {merges.length > 0 ? <Divider /> : null}
            {merges.map((action) => (
              <Button
                key={action.kind}
                label={action.label}
                systemImage={action.symbol}
                onPress={() => onMergeAction(dive, action)}
              />
            ))}
            <Divider />
            <Button
              label={t('ui.select')}
              systemImage="checkmark.circle"
              onPress={() => onStartSelecting(dive.id)}
            />
            <Button
              label={t('ui.delete')}
              systemImage="trash"
              role="destructive"
              onPress={() => onDeleteDive(dive)}
            />
          </ContextMenu.Items>
          <ContextMenu.Trigger>
            <Button
              onPress={() => onSelectDive(row.id)}
              modifiers={[
                // The row's own texts are shorthand (a bare "12", a run of
                // star images, "20.1 m" over "42:15"); VoiceOver reads the
                // sentence from the presentation model instead.
                accessibilityLabel(row.accessibilityLabel),
                ...(row.id === openDiveId
                  ? [listRowBackground(OPEN_ROW), accessibilityAddTraits(['isSelected'])]
                  : []),
              ]}>
              <DiveRowContent row={row} chevron={!inSidebar} />
            </Button>
          </ContextMenu.Trigger>
        </ContextMenu>
        {swipe ? (
          <SwipeActions.Actions edge="leading" allowsFullSwipe={false}>
            <Button
              label={swipe.kind === 'remove' ? t('ui.remove') : t('trips.action.add')}
              systemImage={swipe.symbol}
              onPress={() => onTripAction(dive, swipe)}
              modifiers={[tint(ACCENT)]}
            />
          </SwipeActions.Actions>
        ) : null}
        <SwipeActions.Actions edge="trailing">
          <Button
            label={t('ui.delete')}
            systemImage="trash"
            onPress={() => onDeleteDive(dive)}
            modifiers={[tint(DESTRUCTIVE)]}
          />
        </SwipeActions.Actions>
      </SwipeActions>
    );
  };

  return (
    <Host style={{ flex: 1 }}>
      <List modifiers={[listStyle('insetGrouped')]}>
        {resultsText ? null : header}
        {resultsText ? (
          <Section
            header={
              <Text modifiers={[font({ textStyle: 'subheadline' }), foregroundStyle(SECONDARY)]}>
                {resultsText}
              </Text>
            }>
            {null}
          </Section>
        ) : null}
        {sections.slice(0, mounted).map((section, index) => (
          <Section
            key={section.key}
            header={
              // While selecting, the list is about marking dives: a header that
              // navigated away would drop the selection.
              section.tripId !== 0 && !selectedIds ? (
                <Button
                  onPress={() => onOpenTrip(section.tripId)}
                  modifiers={[
                    buttonStyle('plain'),
                    accessibilityLabel(`${section.title}, ${sectionSubtitle(section)}`),
                    accessibilityHint(t('diveList.opensTrip')),
                    ...mountMore(index),
                  ]}>
                  <SectionHeader
                    title={section.title}
                    subtitle={sectionSubtitle(section)}
                    chevron
                  />
                </Button>
              ) : (
                <SectionHeader
                  title={section.title}
                  subtitle={sectionSubtitle(section)}
                  modifiers={mountMore(index)}
                />
              )
            }>
            <List.ForEach
              data={section.dives}
              keyExtractor={diveKey}
              overscanCount={OVERSCAN}
              estimatedItemSize={ROW_HEIGHT}>
              {renderDive}
            </List.ForEach>
          </Section>
        ))}
      </List>
    </Host>
  );
}

/** Shown while the logbook is still being read. */
export function DiveListSkeleton() {
  const rows = skeletonRows();
  return (
    <Host style={{ flex: 1 }}>
      <List
        modifiers={[
          listStyle('insetGrouped'),
          redacted('placeholder'),
          disabled(true),
          accessibilityLabel(t('ui.loadingDives')),
        ]}>
        <Section header={<SectionHeader title={t('ui.tripLocation')} subtitle="8 dives - 12 Mar 2024" />}>
          {rows.map((row) => (
            <VStack key={row.id} modifiers={[accessibilityHidden(true)]}>
              <DiveRowContent row={row} />
            </VStack>
          ))}
        </Section>
      </List>
    </Host>
  );
}

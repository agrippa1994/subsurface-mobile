// AI-generated (Claude)
// Dive detail: the dive's own record plus the profile diagram.
//
// The dive and its profile are their own queries rather than something derived
// from the list, because the list rows carry neither. Ids are process-local
// (see modules/ssrf-core/cpp/API.md), so a reload of the log removes both keys -
// which is why the lookup failing renders "not found" instead of throwing.
//
// This screen is React Native rather than SwiftUI: the profile is a Skia
// canvas, and a SwiftUI list cannot host one. It still draws the grouped-list
// look - section titles over rounded cards of separated rows - so it sits
// next to the native screens without looking off.

import { splitTags } from '@/models/gear';
import { HeaderAction } from '@/components/header-action';
import { SymbolView } from '@/components/symbol';
import { Link, Redirect, Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { PlanNotesView } from '@/components/plan-notes-view';
import { ProfileChart } from '@/components/profile-chart';
import { ProfileFullscreen } from '@/components/profile-fullscreen';
import { StatusView } from '@/components/status-view';
import { Spacing } from '@/constants/theme';
import { DivePhotos } from '@/features/dives/photos';
import { useDivePhotos } from '@/features/dives/use-dive-photos';
import { ComputerPicker } from '@/features/dives/computer-picker';
import { useComputerSelection } from '@/features/dives/use-computer-selection';
import { useLeaveWhenGone } from '@/features/history/use-leave-when-gone';
import { IS_TABLET } from '@/hooks/use-adaptive-layout';
import { useTheme } from '@/hooks/use-theme';
import { useCurrentDiveId } from '@/lib/merged-dives';
import { formatDepth, formatTemperature, formatVolume, formatWeight } from '@/models';
import {
  computerFigures,
  computerLabels,
  diveModeLabel,
  makeFirstLabel,
  plotForComputer,
} from '@/models/dive-computers';
import { MANUAL_DC_MODEL } from '@/models/dive-basics';
import { profileCalculationNote } from '@/models/disclaimer';
import { toDiveRow } from '@/models/dive-list';
import { buildProfilePlot } from '@/models/profile-plot';
import { errorText } from '@/models/errors';
import { useDive, useProfile, useSites } from '@/queries/logbook';
import { useProfileSeries, useUnits } from '@/queries/settings';
import { isSyncedToSsi, useSsiAccount } from '@/queries/ssi';
import { t } from '@/i18n';

import { Header } from './header';
import { ActionRow, Row, Section, StarRow, TagsRow } from './rows';
import {
  CsvExportSection,
  CylinderRow,
  EquipmentSection,
  MergeSection,
  ShareSection,
  SiteSection,
  TripSection,
  WeightRow,
} from './sections';
import type { DiveStackPath } from './stack-path';

export function DiveDetailScreen({ stackPath }: { stackPath: DiveStackPath }) {
  const { id } = useLocalSearchParams<{ id: string }>();
  const diveId = Number(id);
  const currentId = useCurrentDiveId(diveId);
  const units = useUnits();
  // Which series the profile draws (gradient factors, ceilings, grid). A display
  // preference only - all are in every plot_info, so a toggle costs no recomputation.
  const profileSeries = useProfileSeries();
  const theme = useTheme();
  const router = useRouter();
  const [expanded, setExpanded] = useState(false);

  // Both are keyed on the dive id and live under the log subtree, so a reload
  // drops them: ids are process-local and mean nothing across a load.
  const diveQuery = useDive(diveId);
  const computer = useComputerSelection(diveId, diveQuery.data?.dcs.length ?? 0);
  const profileQuery = useProfile(diveId, computer.index);
  // Whether the SSI row offers an upload or points at Settings. A network
  // query, unlike everything else on this screen - see src/queries/ssi.ts.
  const ssiAccount = useSsiAccount();
  const { data: sites = [] } = useSites();
  const dive = diveQuery.data;
  const media = useDivePhotos(dive);
  const profile = profileQuery.data;

  const plot = useMemo(
    () =>
      dive && profile
        ? plotForComputer(
            buildProfilePlot(profile, dive.dcs[computer.index]?.events ?? []),
            dive.dcs,
            computer.index,
          )
        : null,
    [computer.index, dive, profile],
  );

  const failure = diveQuery.error ?? profileQuery.error;
  // Undone or redone away: the dive may be back as soon as the undo is undone, but
  // the screen has nothing to show until then.
  useLeaveWhenGone(failure !== null && currentId === diveId);

  // Merged since this screen opened, from here or from anywhere else: the dive
  // goes on under a new id, and only then would the lookup below fail.
  if (currentId !== diveId) {
    return <Redirect href={`${stackPath}/${currentId}`} />;
  }

  if (failure) {
    return (
      <StatusView
        kind="error"
        title={t('dive.notFound')}
        description={errorText(failure)}
        systemImage="questionmark.circle"
      />
    );
  }

  if (!dive || !profile) {
    return <StatusView kind="loading" title={t('dive.opening')} />;
  }

  const row = toDiveRow(dive, units);
  const dc = dive.dcs[computer.index];
  const severalComputers = dive.dcs.length > 1;
  const manualComputer = dc?.model === MANUAL_DC_MODEL;
  const synced = isSyncedToSsi(dive);
  const notes = dive.notes.trim();
  // A site with a position gets a section of its own, with the map.
  const siteOnMap = sites.some((site) => site.uuid === dive.siteUuid && site.hasGps);
  const { ordinary: tags, gear: equipmentIds } = splitTags(dive.tags);
  const hasPeopleOrPlace =
    (dive.siteName !== '' && !siteOnMap) ||
    dive.buddy !== '' ||
    dive.diveguide !== '' ||
    dive.suit !== '' ||
    tags.length > 0;

  return (
    <ScrollView
      style={{ backgroundColor: theme.background }}
      contentContainerStyle={styles.content}
      contentInsetAdjustmentBehavior="automatic"
    >
      <Stack.Screen options={{ title: row.title }} />
      {/* A native bar button item rather than a custom headerRight view, so it
          gets the system Edit look (liquid glass on iOS 26). */}
      <HeaderAction history label={t('common.edit')} onPress={() => router.push(`${stackPath}/edit/${dive.id}`)} />

      <Header
        dive={dive}
        dateText={row.dateText}
        timeText={row.timeText}
        numberText={row.numberText}
      />

      {dive.planned ? (
        <Text style={[styles.plannedBanner, { color: theme.warning }]}>
          {t('dive.plannedBanner')}
        </Text>
      ) : null}

      <Section
        title={t('dive.profile')}
        inset
        footer={
          manualComputer
            ? `${t('dive.manualProfile')} ${profileCalculationNote()}`
            : plot
              ? profileCalculationNote()
              : undefined
        }
        action={
          IS_TABLET && plot ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('dive.fullScreen')}
              hitSlop={Spacing.three}
              onPress={() => setExpanded(true)}>
              <SymbolView
                name="arrow.up.left.and.arrow.down.right"
                size={17}
                tintColor={theme.accent}
              />
            </Pressable>
          ) : undefined
        }
      >
        {severalComputers ? (
          <View style={styles.computerPicker}>
            <ComputerPicker
              labels={computerLabels(dive.dcs)}
              selectedIndex={computer.index}
              onSelect={computer.select}
              onMakeFirst={computer.makeFirst}
            />
          </View>
        ) : null}
        {plot ? (
          <ProfileChart
            key={computer.index}
            plot={plot}
            pi={profile}
            units={units}
            series={profileSeries}
            markers={media.markers}
          />
        ) : (
          <Text style={[styles.placeholder, { color: theme.textSecondary }]}>
            {t('dive.noProfile')}
          </Text>
        )}
      </Section>

      {/* Turning a phone, or the button on a tablet, hands the same plot the whole screen. */}
      {plot ? (
        <ProfileFullscreen
          title={manualComputer ? t('dive.addedManually', { title: row.title }) : row.title}
          chartKey={computer.index}
          expanded={expanded}
          onClose={() => setExpanded(false)}
          accessory={
            severalComputers ? (
              <ComputerPicker
                compact
                labels={computerLabels(dive.dcs)}
                selectedIndex={computer.index}
                onSelect={computer.select}
                onMakeFirst={computer.makeFirst}
              />
            ) : null
          }
          plot={plot}
          pi={profile}
          units={units}
          series={profileSeries}
          markers={media.markers}
        />
      ) : null}

      {Platform.OS === 'ios' || dive.pictures?.length ? (
        <Section
          title={t('dive.media.title')}
          action={Platform.OS === 'ios' ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('dive.media.about')}
              hitSlop={Spacing.three}
              onPress={() => Alert.alert(t('dive.media.title'), t('dive.media.hint'))}>
              <SymbolView name="info.circle" size={17} tintColor={theme.accent} />
            </Pressable>
          ) : null}
        >
          <DivePhotos key={dive.id} dive={dive} media={media} />
        </Section>
      ) : null}

      <Section title={t('dive.details')}>
        {dive.meanDepthMm > 0 ? (
          <Row label={t('dive.field.averageDepth')} value={formatDepth(dive.meanDepthMm, units)} />
        ) : null}
        {/* The summary's mode is the first computer's. With several, each states its own. */}
        {severalComputers ? null : (
          <Row label={t('dive.field.mode')} value={diveModeLabel(dive.divemode)} />
        )}
        {dive.airTempMkelvin > 0 ? (
          <Row label={t('dive.field.airTemperature')} value={formatTemperature(dive.airTempMkelvin, units)} />
        ) : null}
        {dive.sac > 0 ? (
          <Row label={t('dive.field.sac')} value={`${formatVolume(dive.sac, units)}/min`} />
        ) : null}
        {dive.otu > 0 ? <Row label={t('common.otu')} value={String(Math.round(dive.otu))} /> : null}
        {dive.maxcns > 0 ? <Row label={t('common.cns')} value={`${Math.round(dive.maxcns)} %`} /> : null}
        {dive.rating > 0 ? <StarRow label={t('dive.field.rating')} value={dive.rating} /> : null}
        {dive.visibility > 0 ? <StarRow label={t('dive.field.visibility')} value={dive.visibility} /> : null}
      </Section>

      <SiteSection dive={dive} stackPath={stackPath} />

      {hasPeopleOrPlace ? (
        <Section title={t('dive.peopleAndPlace')}>
          {dive.siteName && !siteOnMap ? <Row label={t('dive.field.diveSite')} value={dive.siteName} /> : null}
          {dive.buddy ? <Row label={t('dive.field.buddy')} value={dive.buddy} /> : null}
          {dive.diveguide ? <Row label={t('dive.field.divemaster')} value={dive.diveguide} /> : null}
          {dive.suit ? <Row label={t('dive.field.suit')} value={dive.suit} /> : null}
          {tags.length > 0 ? <TagsRow tags={tags} /> : null}
        </Section>
      ) : null}

      <TripSection dive={dive} stackPath={stackPath} />

      {notes !== '' ? (
        <Section title={dive.planned ? t('dive.plan') : t('dive.notes')}>
          {dive.planned ? (
            <View style={styles.planNotes}>
              <PlanNotesView notes={notes} />
            </View>
          ) : (
            <Text selectable style={[styles.notes, { color: theme.text }]}>
              {notes}
            </Text>
          )}
        </Section>
      ) : null}

      {equipmentIds.length > 0 ? <EquipmentSection ids={equipmentIds} /> : null}

      {dive.cylinders.length > 0 ? (
        <Section title={t('dive.cylinders')}>
          {dive.cylinders.map((cylinder, index) => (
            <CylinderRow key={index} cylinder={cylinder} index={index} />
          ))}
        </Section>
      ) : null}

      {dive.weightsystems.length > 0 ? (
        <Section title={t('dive.weights')}>
          {dive.weightsystems.map((weight, index) => (
            <WeightRow key={index} weight={weight} />
          ))}
          {dive.weightsystems.length > 1 ? (
            <Row label={t('dive.field.total')} value={formatWeight(dive.totalWeightGrams, units)} emphasized />
          ) : null}
        </Section>
      ) : null}

      {dc ? (
        <Section
          title={manualComputer ? t('dive.source') : t('dive.diveComputer')}
          footer={
            severalComputers
              ? t('dive.wholeDiveNote')
              : undefined
          }
        >
          {manualComputer ? (
            <Row label={t('dive.diveComputer')} value={t('dive.noneManual')} />
          ) : (
            <Row label={t('dive.field.model')} value={dc.model || t('dive.unknown')} />
          )}
          {dc.serial ? <Row label={t('dive.field.serial')} value={dc.serial} /> : null}
          {dc.fwVersion ? <Row label={t('dive.field.firmware')} value={dc.fwVersion} /> : null}
          {manualComputer ? null : <Row label={t('dive.field.samples')} value={String(dc.sampleCount)} />}
          {severalComputers
            ? computerFigures(dc, units).map(({ label, value }) => (
                <Row key={label} label={label} value={value} />
              ))
            : null}
          {/* Desktop's "Make first dive computer": what reads the first computer
              (the mode in the summary, SSI upload, CSV export) reads this one after. */}
          {severalComputers && computer.index > 0 ? (
            <ActionRow
              symbol="arrow.up"
              label={makeFirstLabel()}
              detail={t('dive.makeFirstDetail')}
              onPress={() => computer.makeFirst(computer.index)}
            />
          ) : null}
        </Section>
      ) : null}

      {/* A plan never happened, and an SSI logbook is of dives that did. */}
      {dive.planned ? null : (
      <Section
        title={t('nav.ssi')}
        footer={
          ssiAccount.data === null
            ? t('dive.ssi.signIn')
            : severalComputers
              ? t('dive.ssi.firstComputer', { computer: computerLabels(dive.dcs)[0] })
              : undefined
        }
      >
        {ssiAccount.data === null ? (
          <ActionRow symbol="icloud.slash" label={t('dive.ssi.notSignedIn')} disabled />
        ) : (
          <Link href={`${stackPath}/ssi/${dive.id}`} asChild>
            <ActionRow
              symbol={synced ? 'checkmark.icloud' : 'icloud.and.arrow.up'}
              label={synced ? t('dive.ssi.syncAgain') : t('dive.ssi.sync')}
              detail={synced ? t('dive.ssi.synced') : t('dive.ssi.pickSite')}
              chevron
            />
          </Link>
        )}
      </Section>
      )}

      <MergeSection diveId={dive.id} />

      <ShareSection dive={dive} />

      <CsvExportSection dive={dive} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: Spacing.three,
    gap: Spacing.four,
    paddingBottom: Spacing.six,
  },
  computerPicker: {
    marginBottom: Spacing.two,
  },
  placeholder: {
    fontSize: 15,
    textAlign: 'center',
    paddingVertical: Spacing.four,
  },
  planNotes: {
    padding: Spacing.three,
  },
  plannedBanner: {
    fontSize: 15,
    fontWeight: '600',
  },
  notes: {
    fontSize: 17,
    lineHeight: 22,
    padding: Spacing.three,
  },
});

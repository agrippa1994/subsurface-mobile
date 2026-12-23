// AI-generated (Claude)
// The parts of the dive detail that bring their own data. Each is a component of its
// own because the screen returns early while the dive loads, before their hooks could run.

import { equipmentHref } from '@/features/equipment/destination';
import { useGear, useGearIndex } from '@/queries/equipment';
import { money } from '@/features/equipment/money';
import { diveEquipmentCosts } from '@/models/equipment';
import { Link, useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { MAPS_AVAILABLE, SiteMap } from '@/components/site-map';
import { Spacing } from '@/constants/theme';
import { useDiveCsvExport } from '@/features/dives/use-dive-csv-export';
import { useShareDive } from '@/features/dives/use-share-dive';
import { useDiveMerge } from '@/features/dives/use-dive-merge';
import { useRunTripAction } from '@/features/dives/use-trip-actions';
import { MAPS_PLATFORM, useOpenInMaps } from '@/features/sites/use-open-in-maps';
import { useTheme } from '@/hooks/use-theme';
import type { Cylinder, Dive, WeightSystem } from '@/models';
import { formatGasMix, formatPressure, formatVolume, formatWeight } from '@/models';
import { computerLabels } from '@/models/dive-computers';
import { isManualDive } from '@/models/dive-basics';
import { mapsAppName } from '@/models/maps-link';
import { toSiteRow } from '@/models/site-edit';
import { CSV_FORMATS } from '@/models/transfer';
import {
  adjacentTripsByDive,
  tripActionsFor,
  tripSubtitle,
  tripTitle,
} from '@/models/trips';
import { useDives, useSites, useTrips } from '@/queries/logbook';
import { useUnits } from '@/queries/settings';
import { t } from '@/i18n';

import { ActionRow, Row, Section, spoken } from './rows';
import { SITE_PATH, type DiveStackPath } from './stack-path';

/**
 * The dive site, when it has a position: a small map of it, the site itself one tap
 * away - as the Sites tab shows it, with its other dives - and the maps app for
 * directions. A site without a position stays a line under People and place.
 */
export function SiteSection({ dive, stackPath }: { dive: Dive; stackPath: DiveStackPath }) {
  const router = useRouter();
  const openInMaps = useOpenInMaps();
  const { data: sites = [] } = useSites();
  const site = sites.find((candidate) => candidate.uuid === dive.siteUuid);
  if (!site?.hasGps) {
    return null;
  }
  const row = toSiteRow(site);
  const openSite = () => router.push(`${SITE_PATH[stackPath]}/${site.uuid}`);
  return (
    <Section title={t('dive.field.diveSite')}>
      {MAPS_AVAILABLE ? (
        <Pressable
          key="map"
          onPress={openSite}
          accessibilityRole="button"
          accessibilityLabel={t('dive.site.map', { title: row.title })}
          accessibilityHint={t('dive.site.mapHint')}
          style={({ pressed }) => [styles.siteMap, pressed ? { opacity: 0.8 } : null]}
        >
          {/* A picture of the place, not a map to pan: the tap is the row's. */}
          <View pointerEvents="none" style={{ flex: 1 }}>
            <SiteMap
              latUdeg={site.latUdeg}
              lonUdeg={site.lonUdeg}
              title={row.title}
              height={150}
              flush
            />
          </View>
        </Pressable>
      ) : null}
      <ActionRow
        key="site"
        symbol="mappin.and.ellipse"
        label={row.title}
        detail={`${row.subtitle} - ${row.countText}`}
        chevron
        onPress={openSite}
        accessibilityHint={t('dive.site.rowHint')}
      />
      <ActionRow
        key="maps"
        symbol="map"
        label={t('dive.site.openInMaps')}
        detail={t('dive.site.directions', { app: mapsAppName(MAPS_PLATFORM) })}
        onPress={() => openInMaps(site)}
      />
    </Section>
  );
}

/**
 * The dive's trip, or what it can do without one. Its own component for the same
 * reason as the export below: the screen's early returns come before these
 * queries could be called.
 */
export function TripSection({ dive, stackPath }: { dive: Dive; stackPath: DiveStackPath }) {
  const { data: dives = [] } = useDives();
  const { data: trips = [] } = useTrips();
  const runTripAction = useRunTripAction(stackPath);
  const trip = trips.find((candidate) => candidate.id === dive.tripId);
  const adjacent = adjacentTripsByDive(dives, trips).get(dive.id);
  const actions = tripActionsFor(dive, adjacent);

  return (
    <Section title={t('dive.trip')}>
      {actions.map((action) =>
        action.kind === 'open' ? (
          <ActionRow
            key={action.kind}
            symbol={action.symbol}
            label={trip ? tripTitle(trip.location) : action.label}
            detail={trip ? tripSubtitle(trip) : undefined}
            chevron
            onPress={() => runTripAction(dive, action)}
          />
        ) : (
          <ActionRow
            key={`${action.kind}-${action.label}`}
            symbol={action.symbol}
            label={action.label}
            chevron={action.kind === 'pick'}
            onPress={() => runTripAction(dive, action)}
          />
        ),
      )}
    </Section>
  );
}

/**
 * The merges this dive offers, if any. Its own component for the same reason as
 * the trip section above.
 */
export function MergeSection({ diveId }: { diveId: number }) {
  const { actionsFor, confirmMerge } = useDiveMerge();
  const actions = actionsFor(diveId);
  if (actions.length === 0) {
    return null;
  }
  return (
    <Section title={t('dive.merge')}>
      {actions.map((action) => (
        <ActionRow
          key={action.kind}
          symbol={action.symbol}
          label={action.label}
          detail={action.detail}
          onPress={() => confirmMerge(diveId, action)}
        />
      ))}
    </Section>
  );
}

/** Its own component for the same reason as the CSV section below. */
export function ShareSection({ dive }: { dive: Dive }) {
  const { busy, share } = useShareDive(dive);
  return (
    <Section title={t('dive.share.title')} footer={t('dive.share.leftOut')}>
      <ActionRow
        symbol="square.and.arrow.up"
        label={t('diveForm.shareDive')}
        detail={t('dive.share.detail')}
        disabled={busy}
        onPress={share}
      />
    </Section>
  );
}

/**
 * The CSV flavours of desktop Subsurface's export dialog, one row each. Its own
 * component so the export hook is only mounted once the dive has loaded.
 */
export function CsvExportSection({ dive }: { dive: Dive }) {
  const { busy, share } = useDiveCsvExport(dive);
  return (
    <Section
      title={t('dive.csv.title')}
      footer={
        dive.dcs.length > 1
          ? t('dive.csv.firstComputer', { computer: computerLabels(dive.dcs)[0] })
          : undefined
      }
    >
      {CSV_FORMATS.map(({ format, label, description }) => (
        <ActionRow
          key={format}
          symbol="square.and.arrow.up"
          label={label}
          detail={
            format === 'details' && isManualDive(dive)
              ? t('dive.csv.manualDetails')
              : description
          }
          disabled={busy}
          onPress={() => share(format)}
        />
      ))}
    </Section>
  );
}

export function EquipmentSection({ ids }: { ids: string[] }) {
  const { data: dives } = useDives();
  const index = useGearIndex(dives);
  const { data, isPending } = useGear();
  if (isPending) return null;

  const { rows, totals } = diveEquipmentCosts(ids, data?.items ?? [], index);

  return (
    <Section title={t('gear.title')}>
      {rows.map(({ id, item, cost, currency }) => {
        if (!item) {
          return (
            <Row
              key={id}
              label={t('gear.unknown')}
              value={`…${id.slice(-8)}`}
            />
          );
        }
        const model = [item.manufacturer, item.model].filter(Boolean).join(' ');
        const detail = [item.category, model]
          .filter((part) => part && part !== item.name)
          .join(' · ');
        return (
          <Link
            key={id}
            push
            href={equipmentHref({ kind: 'detail', id: item.id })}
            asChild
          >
            <ActionRow
              symbol="bag.fill"
              label={item.name}
              detail={detail}
              trailing={money(cost, currency) ?? '—'}
              chevron
            />
          </Link>
        );
      })}
      {Array.from(totals, ([currency, total]) => (
        <Row key={currency} label={t('gear.usage.totalPerDive')} value={money(total, currency)} />
      ))}
    </Section>
  );
}

export function CylinderRow({ cylinder, index }: { cylinder: Cylinder; index: number }) {
  const theme = useTheme();
  const units = useUnits();
  const gas = formatGasMix(
    cylinder.gasmix.o2EffectivePermille,
    cylinder.gasmix.heEffectivePermille,
  );
  const start = cylinder.startMbar || cylinder.sampleStartMbar;
  const end = cylinder.endMbar || cylinder.sampleEndMbar;
  const pressure =
    start > 0 && end > 0
      ? t('statistics.range', { from: formatPressure(start, units), to: formatPressure(end, units) })
      : '';
  const name = cylinder.description || t('dive.cylinderNumber', { number: index + 1 });
  const size = cylinder.sizeMl > 0 ? formatVolume(cylinder.sizeMl, units) : '';
  const subtitle = [name, size].filter(Boolean).join(' - ');

  return (
    <View
      style={styles.row}
      accessible
      accessibilityLabel={spoken(name, [gas, size, pressure].filter(Boolean).join(', '))}
    >
      <View style={styles.actionText}>
        <Text style={[styles.label, styles.strong, { color: theme.text }]}>{gas}</Text>
        <Text style={[styles.detail, { color: theme.textSecondary }]}>{subtitle}</Text>
      </View>
      {pressure ? (
        <Text style={[styles.value, { color: theme.textSecondary }]}>{pressure}</Text>
      ) : null}
    </View>
  );
}

export function WeightRow({ weight }: { weight: WeightSystem }) {
  const units = useUnits();
  return (
    <Row
      label={weight.description || t('dive.field.weight')}
      value={formatWeight(weight.weightGrams, units)}
    />
  );
}

const styles = StyleSheet.create({
  siteMap: {
    height: 150,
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
  actionText: {
    flex: 1,
    gap: Spacing.half,
  },
});

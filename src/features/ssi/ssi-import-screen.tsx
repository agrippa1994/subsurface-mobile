// AI-generated (Claude)
// Bringing dives in from SSI: tick the ones to add, or replace the whole logbook.
//
// The list is computed against the logbook as it stands, so a dive the log already
// has is shown but cannot be ticked. Replacing is the one destructive action and asks
// first, stating how many dives exist nowhere else.

import { Stack, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { CheckRow, checkRowStyles } from '@/components/check-row';
import { FormButtonRow, FormSection } from '@/components/form';
import { HeaderAction } from '@/components/header-action';
import { SkeletonGroup, SkeletonText } from '@/components/skeleton';
import { StatusView } from '@/components/status-view';
import { TextButton } from '@/components/text-button';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { alertFailure, confirm } from '@/lib/alerts';
import { operationSucceeded } from '@/lib/haptics';
import { formatDiveDate } from '@/models/date-format';
import { errorText } from '@/models/errors';
import {
  countDivesOnlyInLog,
  describeSsiImport,
  previewSsiLogbook,
  type SsiDivePreview,
} from '@/models/ssi/ssrf-import';
import { formatDepth, type Units } from '@/models/units';
import { formatDuration } from '@/models/duration';
import { useDives, useSites } from '@/queries/logbook';
import { useSettings } from '@/queries/settings';
import {
  useImportSelectedSsiDives,
  useReplaceWithSsiLogbook,
  useSsiDownload,
} from '@/queries/ssi';
import { t } from '@/i18n';

export function SsiImportScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { units } = useSettings();

  const download = useSsiDownload();
  const logDives = useDives();
  const logSites = useSites();
  const importDives = useImportSelectedSsiDives();
  const replaceLog = useReplaceWithSsiLogbook();
  const busy = importDives.isPending || replaceLog.isPending;

  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());

  const preview = useMemo(
    () =>
      download.data && logDives.data
        ? previewSsiLogbook({
            ...download.data,
            existingDives: logDives.data,
            existingSites: logSites.data ?? [],
          })
        : null,
    [download.data, logDives.data, logSites.data],
  );
  const newKeys = useMemo(
    () => (preview ?? []).filter((dive) => !dive.inLog).map((dive) => dive.key),
    [preview],
  );
  const chosen = newKeys.filter((key) => selected.has(key));

  if (download.isPending || logDives.isPending) {
    // The download's paused state means no network: a skeleton would promise a list
    // that is not coming until the connection returns.
    return download.fetchStatus === 'paused' ? (
      <StatusView kind="empty" title={t('ssiImport.offline')} />
    ) : (
      <SsiImportSkeleton />
    );
  }
  if (download.isError || !download.data) {
    return (
      <StatusView
        kind="error"
        title={t('ssiImport.readFailed')}
        description={download.error ? errorText(download.error) : undefined}
        actionLabel={t('common.tryAgain')}
        onAction={() => void download.refetch()}
      />
    );
  }
  if (!preview || preview.length === 0) {
    return <StatusView kind="empty" title={t('ssiImport.noDives')} />;
  }

  const source = download.data;

  const finish = (title: string, message: string) => {
    operationSucceeded();
    Alert.alert(title, message);
    router.back();
  };

  const importChosen = () => {
    importDives.mutate(
      { download: source, keys: new Set(chosen) },
      {
        onSuccess: (result) => {
          // A plain import is the toast's to report, with its Undo.
          if (result.dives > 0 && result.unreadable === 0) {
            operationSucceeded();
            router.back();
          } else {
            finish(t('ssiImport.ssiLogbook'), describeSsiImport(result));
          }
        },
        onError: (caught) => alertFailure(t('ssiImport.importFailed'), caught),
      },
    );
  };

  const replace = () => {
    replaceLog.mutate(source, {
      onSuccess: (result) => finish(t('ssiImport.replaced'), describeSsiImport(result)),
      onError: (caught) => alertFailure(t('ssiImport.replaceFailed'), caught),
    });
  };

  const confirmReplace = () => {
    const current = logDives.data ?? [];
    const lost = countDivesOnlyInLog(current, preview);
    confirm({
      title: t('ssiImport.replaceTitle', { count: preview.length }),
      message: [
        t('ssiImport.replaceRemoved', { count: current.length }),
        lost > 0 ? t('ssiImport.replaceLost', { count: lost }) : t('ssiImport.replaceCopied'),
        t('ssiImport.replaceFinal'),
      ].join(' '),
      action: t('common.replace'),
      destructive: true,
      onConfirm: replace,
    });
  };

  const toggle = (key: string) => {
    setSelected((previous) => {
      const next = new Set(previous);
      if (!next.delete(key)) {
        next.add(key);
      }
      return next;
    });
  };

  const allChosen = newKeys.length > 0 && chosen.length === newKeys.length;

  return (
    <>
      <Stack.Screen options={{ title: t('nav.addSsiDives') }} />
      <HeaderAction
        label={chosen.length > 0 ? t('ssiImport.importCount', { count: chosen.length }) : t('common.import')}
        disabled={busy || chosen.length === 0}
        onPress={importChosen}
      />
      <FlatList
        style={{ backgroundColor: theme.background }}
        contentContainerStyle={styles.content}
        contentInsetAdjustmentBehavior="automatic"
        data={preview}
        extraData={selected}
        keyExtractor={(dive) => dive.key}
        ItemSeparatorComponent={() => (
          <View style={[styles.separator, { backgroundColor: theme.separator }]} />
        )}
        ListHeaderComponent={
          <View style={styles.header}>
            {busy ? (
              <View style={styles.busy}>
                <ActivityIndicator color={theme.accent} />
                <Text style={{ color: theme.textSecondary }}>
                  {replaceLog.isPending ? t('ssiImport.replacing') : t('ssiImport.importing')}
                </Text>
              </View>
            ) : null}
            <FormSection footer={t('ssiImport.replaceFooter')}>
              <FormButtonRow
                label={t('ssiImport.replaceAll')}
                value={String(preview.length)}
                destructive
                onPress={busy ? () => undefined : confirmReplace}
              />
            </FormSection>
            <View style={styles.listTitle}>
              <Text style={[styles.listTitleText, { color: theme.textSecondary }]}>
                {newKeys.length === 0
                  ? t('ssiImport.allIn')
                  : t('ssiImport.newSelected', {
                      dives: t('ssiImport.newDives', { count: newKeys.length }),
                      selected: chosen.length,
                    })}
              </Text>
              {newKeys.length > 0 ? (
                <TextButton
                  label={allChosen ? t('ssiImport.selectNone') : t('download.selectAll')}
                  onPress={() => setSelected(allChosen ? new Set() : new Set(newKeys))}
                />
              ) : null}
            </View>
          </View>
        }
        renderItem={({ item }) => (
          <DiveRow
            dive={item}
            units={units}
            selected={selected.has(item.key)}
            onToggle={() => toggle(item.key)}
          />
        )}
      />
    </>
  );
}

/** Stand-ins of varying length, so the skeleton reads as a list and not a pattern. */
const SKELETON_ROWS = [
  ['#128 Hans Schmidt', '12 Mar 2026 - 18.4 m - 42:10'],
  ['#127 Example Reef', '11 Mar 2026 - 9.2 m - 51:30'],
  ['#126 Lake Site North', '11 Mar 2026 - 24.1 m - 38:45'],
  ['#125 Old Harbour', '2 Feb 2026 - 12.0 m - 47:05'],
  ['#124 Wreck of the Example', '1 Feb 2026 - 31.6 m - 29:50'],
  ['#123 Blue Bay', '1 Feb 2026 - 15.3 m - 44:20'],
  ['#122 Quarry East', '14 Jan 2026 - 21.8 m - 36:15'],
  ['#121 Shore Entry', '13 Jan 2026 - 7.5 m - 58:00'],
  ['#120 The Long Wall', '13 Jan 2026 - 28.9 m - 33:40'],
  ['#119 Tower', '20 Dec 2025 - 10.1 m - 41:25'],
] as const;

/** The page as it will look, down to the card and the rows, so nothing moves on load. */
function SsiImportSkeleton() {
  const theme = useTheme();
  return (
    <>
      <HeaderAction label={t('common.import')} disabled onPress={() => undefined} />
      <ScrollView
        scrollEnabled={false}
        style={{ backgroundColor: theme.background }}
        contentContainerStyle={styles.content}
        contentInsetAdjustmentBehavior="automatic">
        <SkeletonGroup label={t('ssiImport.reading')}>
          <View style={styles.header}>
            <FormSection footer={t('ssiImport.replaceFooter')}>
              <SkeletonText text={t('ssiImport.replaceAll')} style={styles.skeletonButton} />
            </FormSection>
            <View style={styles.skeletonTitle}>
              <SkeletonText text="128 new dives, 0 selected" style={styles.listTitleText} />
            </View>
          </View>
          {SKELETON_ROWS.map(([title, detail]) => (
            <View key={title} style={checkRowStyles.row}>
              <View style={[styles.skeletonCheck, { backgroundColor: theme.backgroundSelected }]} />
              <View style={checkRowStyles.text}>
                <SkeletonText text={title} style={checkRowStyles.title} />
                <SkeletonText text={detail} style={checkRowStyles.detail} />
              </View>
            </View>
          ))}
        </SkeletonGroup>
      </ScrollView>
    </>
  );
}

function DiveRow({
  dive,
  units,
  selected,
  onToggle,
}: {
  dive: SsiDivePreview;
  units: Units;
  selected: boolean;
  onToggle: () => void;
}) {
  const number = dive.number === null ? '' : `#${dive.number} `;
  const title = number + (dive.siteName || t('common.noDiveSite'));
  const detail = [
    formatDiveDate(dive.when),
    dive.maxDepthMm > 0 ? formatDepth(dive.maxDepthMm, units) : '',
    dive.durationSec > 0 ? formatDuration(dive.durationSec) : '',
  ]
    .filter((part) => part !== '')
    .join(' - ');

  return (
    <CheckRow
      title={title}
      detail={dive.inLog ? `${detail} - ${t('ssiImport.inLogbook')}` : detail}
      accessibilityLabel={`${title}, ${detail}${dive.inLog ? `, ${t('ssiImport.alreadyIn')}` : ''}`}
      checked={selected}
      disabled={dive.inLog}
      onPress={onToggle}
    />
  );
}

const styles = StyleSheet.create({
  content: {
    padding: Spacing.three,
    paddingBottom: Spacing.six,
  },
  header: {
    gap: Spacing.four,
  },
  busy: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  listTitle: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.three,
  },
  listTitleText: {
    flexShrink: 1,
    fontSize: 13,
    textTransform: 'uppercase',
  },
  separator: {
    height: StyleSheet.hairlineWidth,
  },
  skeletonButton: {
    fontSize: 17,
  },
  // As high as the button beside the title will be.
  skeletonTitle: {
    minHeight: 44,
    justifyContent: 'center',
  },
  skeletonCheck: {
    width: 22,
    height: 22,
    borderRadius: 11,
  },
});

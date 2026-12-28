// AI-generated (Claude)
// Downloading from a dive computer: pick it, download, review, accept.
//
// Follows the legacy DownloadFromDiveComputer.qml. Plain React Native, like the
// other editors (src/components/form.tsx): it mixes pickers, a progress bar and a
// checklist, none of which a SwiftUI form hosts well.

import { Stack, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';

import { ActionButton } from '@/components/action-button';
import { CheckRow } from '@/components/check-row';
import { FormButtonRow, FormSection } from '@/components/form';
import { Sheet } from '@/components/sheet';
import { TextButton } from '@/components/text-button';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { selectionChanged } from '@/lib/haptics';
import {
  adapterMessage,
  computerLabel,
  connectionLabel,
  downloadedDiveRows,
} from '@/models/dive-computer';
import { useUnits } from '@/queries/settings';

import { ChoiceList, type Choice } from './choice-list';
import { useDiveComputer, type DiveComputerScreen } from './use-dive-computer';
import { t } from '@/i18n';

type PickerKind = 'vendor' | 'product' | 'connection';

export function DownloadScreen() {
  const router = useRouter();
  const onDone = useCallback(() => {
    if (router.canGoBack()) {
      router.back();
    }
  }, [router]);
  const screen = useDiveComputer(onDone);
  const reviewing = screen.outcome.kind === 'review';

  return (
    <>
      {/* Leaving would cancel: only the Cancel button does that, and says so. */}
      <Stack.Screen options={{ gestureEnabled: !screen.running, headerBackVisible: !screen.running }} />
      {reviewing ? <Review screen={screen} /> : <Setup screen={screen} />}
    </>
  );
}

function Setup({ screen }: { screen: DiveComputerScreen }) {
  const theme = useTheme();
  const [picking, setPicking] = useState(false);
  // Kept once chosen, so that the list does not change while its sheet slides away.
  const [picker, setPicker] = useState<PickerKind>('vendor');
  const pick = (kind: PickerKind) => {
    setPicker(kind);
    setPicking(true);
  };
  const close = () => setPicking(false);

  const vendorChoices = useMemo<Choice<string>[]>(
    () => screen.vendors.map(({ vendor }) => ({ key: vendor, label: vendor, value: vendor })),
    [screen.vendors],
  );
  const productChoices = useMemo<Choice<string>[]>(
    () => screen.products.map((product) => ({ key: product, label: product, value: product })),
    [screen.products],
  );
  const connectionChoices = useMemo(
    () =>
      screen.choices.map((device) => ({
        key: device.address,
        label: connectionLabel(device),
        detail: device.vendor ? `${device.vendor} ${device.product}` : device.address,
        value: device,
      })),
    [screen.choices],
  );

  const adapter = adapterMessage(screen.scan.adapter);
  const notice = screen.permissionDenied
    ? t('download.adapter.unauthorized')
    : adapter;
  const { outcome, status, running } = screen;

  return (
    <ScrollView
      style={{ backgroundColor: theme.background }}
      contentContainerStyle={styles.content}
      contentInsetAdjustmentBehavior="automatic"
      // Taps in the sheets below go through here, also while their keyboard is open.
      keyboardShouldPersistTaps="handled">
      {notice ? (
        <Text style={[styles.notice, { color: theme.danger }]}>{notice}</Text>
      ) : null}

      <FormSection
        title={t('common.diveComputer')}
        footer={t('download.bluetoothHint')}>
        <FormButtonRow
          label={t('download.vendor')}
          value={screen.vendor || t('download.choose')}
          onPress={() => pick('vendor')}
        />
        <FormButtonRow
          label={t('download.model')}
          value={screen.product || t('download.choose')}
          onPress={() => pick(screen.vendor === '' ? 'vendor' : 'product')}
        />
        <FormButtonRow
          label={t('download.connection')}
          value={screen.connection ? connectionLabel(screen.connection) : t('download.choose')}
          onPress={() => pick('connection')}
        />
      </FormSection>

      {screen.remembered.length > 0 ? (
        <FormSection title={t('download.previouslyUsed')}>
          {screen.remembered.map((computer) => (
            <FormButtonRow
              key={`${computer.vendor}/${computer.product}/${computer.address}`}
              label={computerLabel(computer)}
              value={
                computer.address === screen.connection?.address && computer.product === screen.product
                  ? t('diveForm.selected')
                  : undefined
              }
              onPress={() => screen.pickRemembered(computer)}
            />
          ))}
        </FormSection>
      ) : null}

      <FormSection title={t('common.options')}>
        <OptionRow
          label={t('download.forceAll')}
          value={screen.force}
          disabled={running}
          onChange={screen.setForce}
        />
        <OptionRow
          label={t('download.syncTime')}
          value={screen.syncTime}
          disabled={running}
          onChange={screen.setSyncTime}
        />
      </FormSection>

      {running ? (
        <View style={styles.progress}>
          <Progress fraction={status.fraction} />
          <Text style={[styles.progressText, { color: theme.textSecondary }]} numberOfLines={2}>
            {status.text || t('download.connecting')}
          </Text>
        </View>
      ) : null}

      {!running && outcome.kind !== 'none' ? (
        <View style={styles.outcome}>
          <Text
            style={[
              styles.outcomeTitle,
              { color: outcome.kind === 'failed' ? theme.danger : theme.text },
            ]}>
            {outcome.title}
          </Text>
          {outcome.detail !== '' ? (
            <Text selectable style={{ color: theme.textSecondary }}>
              {outcome.detail}
            </Text>
          ) : null}
        </View>
      ) : null}

      {running ? (
        <ActionButton label={t('common.cancel')} onPress={screen.cancel} />
      ) : (
        <ActionButton
          primary
          label={screen.downloadLabel}
          disabled={!screen.canDownload}
          onPress={screen.download}
        />
      )}

      {screen.shareLog && outcome.kind === 'failed' ? (
        <ActionButton label={t('download.shareLog')} onPress={screen.shareLog} />
      ) : null}

      {/* One sheet, whose list changes: iOS drops a sheet that opens as another one closes.
          The keys give each list a search of its own. */}
      <Sheet
        visible={picking}
        title={
          {
            vendor: t('download.vendor'),
            product: screen.vendor,
            connection: t('download.connection'),
          }[picker]
        }
        right={{ label: t('common.done'), onPress: close }}
        onClose={close}
      >
        {picker === 'vendor' ? (
          <ChoiceList
            key="vendor"
            choices={vendorChoices}
            selectedKey={screen.vendor}
            onSelect={(vendor) => {
              screen.setVendor(vendor);
              // Straight on to the model; nobody picks a vendor and stops.
              setPicker('product');
            }}
          />
        ) : picker === 'product' ? (
          <ChoiceList
            key="product"
            choices={productChoices}
            selectedKey={screen.product}
            onSelect={(product) => {
              screen.setProduct(product);
              close();
            }}
          />
        ) : (
          <ChoiceList
            key="connection"
            searchable={false}
            choices={connectionChoices}
            selectedKey={screen.connection?.address}
            emptyText={
              screen.scan.adapter === 'on' || screen.scan.adapter === 'unknown'
                ? t('download.looking')
                : (adapter ?? undefined)
            }
            footer={
              <View style={styles.pickerFooter}>
                <OptionRow
                  label={t('download.showAllDevices')}
                  value={screen.showAllDevices}
                  onChange={screen.setShowAllDevices}
                />
                <ActionButton label={t('download.rescan')} onPress={screen.rescan} />
              </View>
            }
            onSelect={(device) => {
              screen.setConnection(device);
              close();
            }}
          />
        )}
      </Sheet>
    </ScrollView>
  );
}

function Review({ screen }: { screen: DiveComputerScreen }) {
  const theme = useTheme();
  const units = useUnits();
  const rows = useMemo(
    () => downloadedDiveRows(screen.status.dives, units),
    [screen.status.dives, units],
  );
  const count = screen.selected.size;

  return (
    <ScrollView
      style={{ backgroundColor: theme.background }}
      contentContainerStyle={styles.content}
      contentInsetAdjustmentBehavior="automatic">
      <View style={styles.outcome}>
        <Text style={[styles.outcomeTitle, { color: theme.text }]}>{screen.outcome.title}</Text>
        {screen.outcome.detail !== '' ? (
          <Text style={{ color: theme.textSecondary }}>{screen.outcome.detail}</Text>
        ) : null}
      </View>

      <View style={styles.selectionRow}>
        <TextButton label={t('download.selectAll')} onPress={screen.selectAll} />
        <TextButton label={t('download.unselectAll')} onPress={screen.selectNone} />
      </View>

      <FormSection>
        {/* One child of the section, which would put a gap between the rows. */}
        <View>
          {rows.map((row) => (
            <CheckRow
              key={row.index}
              title={row.dateText}
              detail={row.detailText}
              checked={screen.selected.has(row.index)}
              onPress={() => {
                selectionChanged();
                screen.toggle(row.index);
              }}
            />
          ))}
        </View>
      </FormSection>

      {screen.accepting ? (
        <ActivityIndicator />
      ) : (
        <ActionButton
          primary
          label={t('download.accept.button', { count })}
          disabled={count === 0}
          onPress={screen.accept}
        />
      )}
      <ActionButton label={t('common.discard')} disabled={screen.accepting} onPress={screen.discard} />
    </ScrollView>
  );
}

function OptionRow({
  label,
  value,
  disabled = false,
  onChange,
}: {
  label: string;
  value: boolean;
  disabled?: boolean;
  onChange: (value: boolean) => void;
}) {
  const theme = useTheme();
  return (
    <View style={styles.optionRow}>
      <Text style={[styles.optionLabel, { color: theme.text }]}>{label}</Text>
      <Switch accessibilityLabel={label} value={value} disabled={disabled} onValueChange={onChange} />
    </View>
  );
}

/** A fraction of 0 means the device has not said how much is coming: it just runs. */
function Progress({ fraction }: { fraction: number }) {
  const theme = useTheme();
  if (fraction <= 0) {
    return <ActivityIndicator />;
  }
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(fraction * 100) }}
      style={[styles.track, { backgroundColor: theme.separator }]}>
      <View
        style={[
          styles.fill,
          { backgroundColor: theme.accent, width: `${Math.min(100, fraction * 100)}%` },
        ]}
      />
    </View>
  );
}


const styles = StyleSheet.create({
  content: { padding: Spacing.three, gap: Spacing.three },
  notice: { fontSize: 15 },
  progress: { gap: Spacing.two },
  progressText: { fontSize: 13 },
  track: { height: 6, borderRadius: 3, overflow: 'hidden' },
  fill: { height: '100%' },
  outcome: { gap: Spacing.one },
  outcomeTitle: { fontSize: 17, fontWeight: '600' },
  selectionRow: { flexDirection: 'row', justifyContent: 'space-between' },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  optionLabel: { flex: 1, fontSize: 17 },
  pickerFooter: { gap: Spacing.two, paddingVertical: Spacing.three },
});

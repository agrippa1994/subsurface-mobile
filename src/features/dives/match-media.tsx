// AI-generated (Claude)
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Keyboard,
  Linking,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { getDive, getHistoryState, listDives } from '../../../modules/ssrf-core/src';
import { SymbolView } from '@/components/symbol';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/i18n';
import { photos } from '@/lib/dive-photos';
import { recordProblem } from '@/lib/diagnostics';
import { savePhotoMatches } from '@/lib/save-photo-matches';
import { describeError, formatErrorLine } from '@/models/errors';
import { formatDiveDateTime } from '@/models/date-format';
import { diveRowTitle } from '@/models/dive-list';
import { photoURI } from '@/models/dive-photos';
import { matchLogbook, selectedGroups, type PhotoMatch } from '@/models/photo-matches';
import { formatDuration } from '@/models/units';
import { Thumb } from './photo-tiles';

export function MatchMedia({ close }: { close: () => void }) {
  const theme = useTheme();
  const client = useQueryClient();
  const [correction, setCorrection] = useState('0');
  const [review, setReview] = useState<PhotoMatch[]>();
  const [progress, setProgress] = useState('');
  const [limited, setLimited] = useState(false);
  const [saving, setSaving] = useState(false);
  const revision = useRef(0);
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  const selected = review?.filter((m) => m.selected !== undefined).length ?? 0;
  const busy = saving || !!progress;

  function cancel() {
    if (saving) return;
    active.current = false;
    close();
  }

  async function scan() {
    const library = photos;
    if (!library || busy) return;
    Keyboard.dismiss();
    if (!/^[+-]?\d+$/.test(correction.trim()) || Math.abs(Number(correction)) > 2147483647) {
      Alert.alert(t('dive.media.invalid'));
      return;
    }
    setProgress(t('dive.media.scanning'));
    try {
      const status = await library.access(true);
      if (!active.current) return;
      if (status !== 'full' && status !== 'limited') {
        Alert.alert(t('dive.media.unavailable'), t('dive.media.retry'), [
          { text: t('common.cancel'), style: 'cancel' },
          { text: t('dive.media.settings'), onPress: () => void Linking.openSettings() },
        ]);
        return;
      }
      setLimited(status === 'limited');
      revision.current = getHistoryState().revision;
      const matches = await matchLogbook(
        listDives(),
        Number(correction),
        {
          read: getDive,
          resolveCloudIDs: library.resolveCloudIDs?.bind(library),
          matches: (a, b) => library.matches(a, b),
          resolve: (id, cloud) => library.resolve(id, cloud),
        },
        () => active.current,
        (done, total) => {
          if (done % 10 === 0 || done === total)
            setProgress(t('dive.media.scanning') + ' ' + done + ' / ' + total);
        },
      );
      if (!active.current) return;
      if (revision.current !== getHistoryState().revision) Alert.alert(t('dive.media.changed'));
      else if (matches.length) setReview(matches);
      else Alert.alert(t('dive.media.none'));
    } catch {
      if (active.current) Alert.alert(t('dive.media.error'), t('dive.media.retry'));
    } finally {
      if (active.current) setProgress('');
    }
  }

  async function save() {
    if (!review || busy || !selected) return;
    if (revision.current !== getHistoryState().revision) {
      setReview(undefined);
      Alert.alert(t('dive.media.changed'));
      return;
    }
    setSaving(true);
    const result = await savePhotoMatches(client, selectedGroups(review));
    const { link, total, write, refresh } = result;
    if (link.kind !== 'complete') recordProblem('media link', link.error);
    else if (link.warning) recordProblem('media link', link.warning);
    if (link.kind === 'unverified') recordProblem('media verify', link.verificationError);
    if (write) recordProblem('media write', write.error);
    if (refresh) recordProblem('media refresh', refresh.error);
    if (!active.current) return;
    setSaving(false);
    setReview(undefined);

    function finish() {
      if (link.kind !== 'complete') {
        const linked = link.kind === 'partial' ? link.linked : undefined;
        const detail = formatErrorLine(describeError(link.error));
        Alert.alert(
          linked === undefined
            ? t('dive.media.unverified')
            : t('dive.media.partial', { linked, total }),
          t('dive.media.rescan') + '\n\n' + detail,
        );
      } else if (refresh) {
        Alert.alert(t('dive.media.refresh'), formatErrorLine(describeError(refresh.error)), [
          { text: 'OK', onPress: close },
        ]);
      } else {
        close();
      }
    }

    function writeFailed(error: unknown) {
      if (!write) return;
      const retry = write.retry;
      Alert.alert(
        t('alerts.saveFailed'),
        t('dive.media.unsaved') + '\n\n' + formatErrorLine(describeError(error)),
        [
          { text: t('common.cancel'), style: 'cancel' },
          {
            text: t('common.tryAgain'),
            onPress: async () => {
              try {
                if (await retry()) finish();
                else Alert.alert(t('dive.media.changed'));
              } catch (retryError) {
                recordProblem('media write', retryError);
                writeFailed(retryError);
              }
            },
          },
        ],
      );
    }
    if (write) writeFailed(write.error);
    else finish();
  }

  return (
    <Modal presentationStyle="pageSheet" animationType="slide" onRequestClose={cancel}>
      <View style={[styles.page, { backgroundColor: theme.background }]}>
        <View style={[styles.bar, { borderBottomColor: theme.separator }]}>
          <Action label={t('common.cancel')} action={cancel} disabled={saving} />
          {review ? (
            <Action
              label={t('common.save') + ' (' + selected + ')'}
              action={save}
              disabled={!selected || busy}
            />
          ) : (
            <Action label={t('dive.media.match')} action={scan} disabled={busy} />
          )}
        </View>
        <View style={styles.intro}>
          <Text style={{ fontSize: 23, fontWeight: '600', color: theme.text }}>
            {t('dive.media.bulk')}
          </Text>
          <Text style={{ fontSize: 15, color: theme.textSecondary }}>
            {t(review ? 'dive.media.confirm' : 'dive.media.scope')}
          </Text>
          {limited && <Text style={{ color: theme.warning }}>{t('dive.media.limited')}</Text>}
        </View>
        {busy ? (
          <View style={styles.intro}>
            <ActivityIndicator />
            <Text style={{ color: theme.text, textAlign: 'center' }}>{progress}</Text>
          </View>
        ) : review ? (
          <FlatList
            data={review}
            keyExtractor={(item) => photoURI(item.asset)}
            renderItem={({ item, index }) => (
              <View style={[styles.row, { borderTopColor: theme.separator }]}>
                <View style={{ width: 100 }}>
                  <Thumb asset={item.asset} />
                  {!item.asset.cloud && (
                    <Text style={{ fontSize: 12, color: theme.warning }}>
                      {t('dive.media.local')}
                    </Text>
                  )}
                </View>
                <View style={{ flex: 1 }}>
                  {item.options.length > 1 && (
                    <Text style={{ color: theme.warning }}>{t('dive.media.overlap')}</Text>
                  )}
                  {item.options.map(({ dive, offsetSec }) => {
                    const checked = item.selected === dive.id;
                    return (
                      <Pressable
                        key={dive.id}
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked }}
                        onPress={() =>
                          setReview((rows) =>
                            rows?.map((row, i) =>
                              i === index
                                ? { ...row, selected: checked ? undefined : dive.id }
                                : row,
                            ),
                          )
                        }
                        style={styles.choice}
                      >
                        <View style={{ flex: 1, gap: Spacing.one }}>
                          <Text style={{ fontSize: 16, fontWeight: '600', color: theme.text }}>
                            {dive.number ? '#' + dive.number + ' ' : ''}
                            {diveRowTitle(dive)}
                          </Text>
                          <Text style={{ fontSize: 14, color: theme.textSecondary }}>
                            {formatDiveDateTime(dive.when)}
                          </Text>
                          <Text style={{ color: theme.textSecondary }}>
                            +{formatDuration(offsetSec)}
                          </Text>
                        </View>
                        <SymbolView
                          name={checked ? 'checkmark.circle.fill' : 'circle'}
                          size={24}
                          tintColor={checked ? theme.accent : theme.textSecondary}
                        />
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            )}
          />
        ) : (
          <View style={styles.intro}>
            <View style={[styles.field, { backgroundColor: theme.backgroundElement }]}>
              <Text style={{ flex: 1, color: theme.text, fontSize: 16 }}>
                {t('dive.media.correction')}
              </Text>
              <TextInput
                value={correction}
                onChangeText={setCorrection}
                accessibilityLabel={t('dive.media.correction')}
                keyboardType="numbers-and-punctuation"
                returnKeyType="done"
                style={{ minWidth: 80, textAlign: 'right', fontSize: 17, color: theme.accent }}
              />
            </View>
            {limited && (
              <Action
                label={t('dive.media.manage')}
                action={() =>
                  void photos?.manage().catch(() => Alert.alert(t('dive.media.unavailable')))
                }
              />
            )}
          </View>
        )}
      </View>
    </Modal>
  );
}
const styles = StyleSheet.create({
  page: { flex: 1, paddingBottom: Spacing.four },
  bar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.three,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  button: { minHeight: 52, justifyContent: 'center' },
  intro: { padding: Spacing.three, gap: Spacing.two },
  row: {
    flexDirection: 'row',
    padding: Spacing.three,
    gap: Spacing.three,
    alignItems: 'center',
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  choice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    minHeight: 52,
    paddingVertical: Spacing.two,
  },
  field: {
    flexDirection: 'row',
    gap: Spacing.two,
    padding: Spacing.three,
    borderRadius: Spacing.three,
    alignItems: 'center',
  },
});
function Action({
  label,
  action,
  disabled = false,
}: {
  label: string;
  action: () => void;
  disabled?: boolean;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={action}
      style={styles.button}
    >
      <Text
        style={{
          fontSize: 17,
          fontWeight: '500',
          color: disabled ? theme.textSecondary : theme.accent,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

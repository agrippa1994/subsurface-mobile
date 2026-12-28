// AI-generated (Claude)
import { useState } from 'react';
import {
  Alert,
  Text,
  TextInput,
  View,
  Keyboard,
  Pressable,
  FlatList,
} from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { uuid } from 'expo';
import { appendClipboard } from './clipboard';
import { getStringAsync } from 'expo-clipboard';
import { AboveKeyboard } from '@/components/form-page';
import { ActionButton } from '@/components/action-button';
import { HeaderAction } from '@/components/header-action';
import { SymbolView } from '@/components/symbol';
import { TextButton } from '@/components/text-button';
import { useDiscardQuestion } from '@/hooks/use-discard-question';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/i18n';
import { alertFailure } from '@/lib/alerts';
import type { EquipmentBook } from '@/lib/equipment-book';
import {
  applyPacking,
  copyList,
  changeList,
  paste,
  propose,
  type Packing,
} from '@/models/packing';
import { useSavePacking } from '@/queries/equipment';
import { Field, Label, styles, Title, tr } from './ui';
import { SourcePicker, type Source } from './picker';
import type { EditorTarget } from './destination';

function initial(target: EditorTarget): Packing {
  if (target.mode === 'edit') return target.source;
  const id = uuid.v4();
  if (target.mode === 'duplicate')
    return copyList(target.source, id, target.source.name + ' · ' + tr('copy'));
  if (target.mode === 'trip' && target.source) return copyList(target.source, id, '', false);
  return { id, name: '', lines: [], template: target.mode === 'template' };
}
export function Editor({ book, target }: { book: EquipmentBook; target: EditorTarget }) {
  const theme = useTheme();
  const router = useRouter();
  const savePacking = useSavePacking();
  const [source] = useState(book);
  const [original] = useState(() => initial(target));
  const [draft, setDraft] = useState(original);
  const [input, setInput] = useState(''),
    [section, setSection] = useState('');
  const [sectionOpen, setSectionOpen] = useState(false);
  const [picker, setPicker] = useState<Source>();
  const [busy, setBusy] = useState(false);
  const changed =
    !!input ||
    !!section ||
    draft.name !== original.name ||
    draft.lines.length !== original.lines.length ||
    draft.lines.some((line, i) => {
      const old = original.lines[i];
      return (
        line.label !== old.label ||
        line.section !== old.section ||
        line.gear !== old.gear ||
        line.packed !== old.packed
      );
    });
  const letGo = useDiscardQuestion({ changed, saving: busy });
  const lines = draft.lines;
  const pending = paste(input, section);
  const staged = propose(lines, pending);
  const templates = source.packing.filter((l) => l.template && l.id !== draft.id);
  const choices = { templates, configs: source.configurations, gear: source.items };
  const available = (['templates', 'configs', 'gear'] as const).filter((k) => choices[k].length);

  async function fromClipboard() {
    try {
      if (!(await appendClipboard(getStringAsync, setInput))) Alert.alert(tr('emptyClipboard'));
    } catch (error) {
      alertFailure(t('gear.saveFailed'), error);
    }
  }
  async function save() {
    if (busy || staged.conflict) return;
    Keyboard.dismiss();
    setBusy(true);
    try {
      const list = { ...draft, name: draft.name.trim(), lines: staged.lines };
      const packing = applyPacking(source.packing, { kind: 'save', list });
      await savePacking.mutateAsync({ base: source, packing });
      letGo();
      if (target.mode === 'trip' || target.mode === 'duplicate')
        router.replace({ pathname: '/tools/packing', params: { id: draft.id } });
      else router.back();
    } catch (error) {
      setBusy(false);
      alertFailure(t('gear.saveFailed'), error);
    }
  }
  const header = (
    <View collapsable={false} style={styles.stack}>
      <Field
        name={draft.template ? 'templateName' : 'tripName'}
        value={draft.name}
        onChangeText={(name) => setDraft({ ...draft, name })}
      />
      {!!available.length && (
        <>
          <Title>{tr('sources')}</Title>
          {available.map((k) => (
            <Pressable
              key={k}
              accessibilityLabel={tr(k) + ', ' + choices[k].length}
              accessibilityRole="button"
              onPress={() => {
                Keyboard.dismiss();
                setPicker(k);
              }}
              style={({ pressed }) => [
                styles.line,
                styles.row,
                { backgroundColor: pressed ? theme.backgroundSelected : theme.backgroundElement },
              ]}
            >
              <Label style={styles.fill}>{tr(k)}</Label>
              <Label small>{choices[k].length}</Label>
              <SymbolView name="chevron.right" size={16} tintColor={theme.textSecondary} />
            </Pressable>
          ))}
        </>
      )}
      <Title>{tr('append')}</Title>
      <Label small>{tr('help')}</Label>
      {sectionOpen ? <Field name="section" value={section} onChangeText={setSection} /> : null}
      <Field name="paste" value={input} onChangeText={setInput} />
      <View style={[styles.line, styles.spread, { flexWrap: 'wrap', rowGap: 0 }]}>
        <TextButton label={tr('clipboard')} onPress={fromClipboard} />
        {!sectionOpen && (
          <TextButton label={'+ ' + tr('addSection')} onPress={() => setSectionOpen(true)} />
        )}
      </View>

      {staged.conflict ? (
        <Text accessibilityLiveRegion="polite" style={{ color: theme.danger }}>
          {tr('conflict')} {staged.conflict}
        </Text>
      ) : (
        !!pending.length && (
          <ActionButton
            primary
            label={tr('apply')}
            onPress={() => {
              Keyboard.dismiss();
              setDraft({ ...draft, lines: staged.lines });
              setInput('');
            }}
          />
        )
      )}
      <Title>{tr('preview') + ' · ' + staged.lines.length}</Title>
      {!staged.lines.length && <Label small>{tr('empty')}</Label>}
    </View>
  );
  const data = staged.lines.map((line, index) => ({ line, index }));
  return (
    <View style={{ flex: 1, backgroundColor: theme.background }} collapsable={false}>
      <Stack.Screen options={{ title: tr(target.mode) }} />
      <HeaderAction
        done
        disabled={
          busy || !!staged.conflict || !draft.name.trim() || lines.some((l) => !l.label.trim())
        }
        label={t('common.save')}
        onPress={save}
      />
      {picker && (
        <SourcePicker
          picker={picker}
          source={source}
          lines={lines}
          section={section}
          exclude={draft.id}
          close={() => setPicker(undefined)}
          apply={(next) => {
            setDraft((previous) => ({ ...previous, lines: next }));
            setPicker(undefined);
          }}
        />
      )}
      <AboveKeyboard>
        <FlatList
          removeClippedSubviews={false}
          automaticallyAdjustKeyboardInsets
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={styles.list}
          data={data}
          keyExtractor={(v) => String(v.index)}
          ListHeaderComponent={header}
          renderItem={({ item: { line, index }, index: position }) => (
            <View collapsable={false} style={styles.stack}>
              {!!line.section && line.section !== data[position - 1]?.line.section && (
                <Title>{line.section}</Title>
              )}

              {index >= lines.length ? (
                <Label style={{ color: theme.action, padding: 12 }}>+ {line.label}</Label>
              ) : (
                <View style={styles.line}>
                  <View style={styles.fill}>
                    <TextInput
                      accessibilityLabel={t('common.name')}
                      style={{
                        fontSize: 17,
                        color: theme.text,
                        minHeight: 48,
                        backgroundColor: theme.backgroundElement,
                        borderRadius: 12,
                        paddingHorizontal: 12,
                      }}
                      value={line.label}
                      onChangeText={(label) =>
                        setDraft({
                          ...draft,
                          lines: lines.map((l, i) => (i === index ? { ...l, label } : l)),
                        })
                      }
                    />
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('common.remove') + ' ' + line.label}
                    style={{ padding: 12 }}
                    onPress={() =>
                      setDraft(changeList(draft, { kind: 'remove', id: draft.id, index }))
                    }
                  >
                    <SymbolView name="minus.circle" tintColor={theme.danger} size={22} />
                  </Pressable>
                </View>
              )}
            </View>
          )}
        />
      </AboveKeyboard>
    </View>
  );
}

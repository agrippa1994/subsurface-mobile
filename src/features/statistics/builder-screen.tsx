// AI-generated (Claude)
// The chart builder: a form in a sheet, with the chart live behind it.
import { useRouter } from 'expo-router';

import { HeaderAction } from '@/components/header-action';
import { MenuRow, NativeForm, Section, SwitchRow } from '@/components/native-rows';
import { t } from '@/i18n';

import { useBuilder } from './use-builder';

export function BuilderScreen() {
  const builder = useBuilder();
  const router = useRouter();
  return (
    <>
      <HeaderAction label={t('common.done')} done onPress={() => router.back()} />
      <NativeForm>
        <Section title={t('builder.whatToShow')} footer={builder.description}>
          {builder.first ? <MenuRow {...builder.first} /> : null}
          {builder.fields.map(({ key, ...menu }) => (
            <MenuRow key={key} {...menu} />
          ))}
          {builder.second ? <MenuRow {...builder.second} /> : null}
          {builder.measures.map(({ key, ...menu }) => (
            <MenuRow key={key} {...menu} />
          ))}
        </Section>
        <Section title={t('builder.howToShow')} footer={t('builder.footer')}>
          {builder.display.map(({ key, ...menu }) => (
            <MenuRow key={key} {...menu} />
          ))}
          {builder.features.map((feature) => (
            <SwitchRow
              key={feature.key}
              label={feature.label}
              value={feature.on}
              onChange={(on) => builder.setFeature(feature.key, on)}
            />
          ))}
        </Section>
      </NativeForm>
    </>
  );
}

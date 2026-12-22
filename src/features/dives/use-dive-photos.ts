// AI-generated (Claude)
// The photos and videos linked to a dive, found again in Photos. Looked up once more
// whenever the app comes back: access, or the library itself, may have changed.
import { useEffect, useState } from 'react';
import { Alert, AppState } from 'react-native';

import { t } from '@/i18n';
import { photos, type Access } from '@/lib/dive-photos';
import type { Dive } from '@/models';
import { parsePhotoURI, type PhotoAsset } from '@/models/dive-photos';

export function useDivePhotos(dive?: Dive) {
  const [access, setAccess] = useState<Access>('unknown');
  const [resolved, setResolved] = useState<Record<string, PhotoAsset>>({});
  const [revision, refresh] = useState(0);
  useEffect(() => {
    if (!photos) return;
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh((n) => n + 1);
    });
    return () => sub.remove();
  }, []);
  useEffect(() => {
    if (!photos) return;
    const library = photos;
    let active = true;
    async function load() {
      const status = await library.access(false);
      if (!active) return;
      setAccess(status);
      const entries = await Promise.all(
        (dive?.pictures ?? []).map(async ({ filename }) => {
          const ref = parsePhotoURI(filename);
          const asset =
            ref && (status === 'full' || status === 'limited')
              ? await library.resolve(ref.id, ref.cloud)
              : null;
          return [filename, asset] as const;
        }),
      );
      if (active)
        setResolved(Object.fromEntries(entries.filter(([, a]) => a)) as Record<string, PhotoAsset>);
    }
    load().catch(() => {
      if (active) setResolved({});
    });
    return () => {
      active = false;
    };
  }, [dive?.pictures, revision]);

  async function open(asset?: PhotoAsset) {
    if (!asset && photos && access === 'unknown') {
      await photos.access(true);
      refresh((n) => n + 1);
      return;
    }
    if (!asset || !(await photos?.open(asset.local).catch(() => false))) {
      Alert.alert(t('dive.media.unavailable'), t('dive.media.retry'));
    }
  }
  const markers = (dive?.pictures ?? [])
    .filter((p) => parsePhotoURI(p.filename))
    .map(({ filename, offsetSec }) => ({
      filename,
      offsetSec,
      duration: resolved[filename]?.video ? resolved[filename].duration : 0,
      onPress: () => open(resolved[filename]),
    }));
  return { access, resolved, markers, open, reload: () => refresh((n) => n + 1) };
}

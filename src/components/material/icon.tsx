// AI-generated (Claude)
// A Material Symbol in a Compose tree. The screens name symbols the way the rest of
// the app does, by SF Symbol, through the same table expo-symbols uses on Android.
import { Icon } from '@expo/ui/jetpack-compose';
import type { ColorValue } from 'react-native';

import { MATERIAL_SYMBOLS, type SFSymbol } from '@/constants/symbols';

import { ICON_ASSETS, type MaterialIconName } from './icon-assets';

/** Without `tint` it takes the content colour of what it sits in, as Compose icons do. */
export function M3Icon({
  size = 24,
  tint,
  label,
  ...icon
}: {
  size?: number;
  tint?: ColorValue;
  label?: string;
} & (
  | {
      /** A Material Symbol by name. */
      name: MaterialIconName;
    }
  | {
      /** Or the SF Symbol the screen knows it as. */
      symbol: SFSymbol;
    }
)) {
  return (
    <Icon
      source={ICON_ASSETS['name' in icon ? icon.name : MATERIAL_SYMBOLS[icon.symbol]]}
      size={size}
      contentDescription={label}
      {...(tint === undefined ? {} : { tint })}
    />
  );
}

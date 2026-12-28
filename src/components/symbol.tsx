// AI-generated (Claude)
// SymbolView that takes the SF Symbol name the screens are written against and
// renders its Material Symbols counterpart on Android. expo-symbols draws SF Symbols
// only on iOS; on Android it needs the other name, and without one shows nothing.

import { SymbolView as ExpoSymbolView, type SymbolViewProps as ExpoSymbolViewProps } from 'expo-symbols';

import { MATERIAL_SYMBOLS, type SFSymbol } from '@/constants/symbols';

export type SymbolViewProps = Omit<ExpoSymbolViewProps, 'name' | 'fallback'> & { name: SFSymbol };

/**
 * Always beside a text, or in a button with a label of its own. So a screen reader passes it
 * over: iOS gives every SF Symbol a name, "remove map pin", which would be read with the row.
 */
export function SymbolView({ name, ...props }: SymbolViewProps) {
  return (
    <ExpoSymbolView
      name={{ ios: name, android: MATERIAL_SYMBOLS[name] }}
      aria-hidden
      {...props}
    />
  );
}

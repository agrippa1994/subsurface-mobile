// AI-generated (Claude)
import { Platform } from 'react-native';

import type { SFSymbol } from '@/constants/symbols';

/** Android's settings begin a row that does something with an icon. iOS has plain text there. */
export const settingsIcon = (symbol: SFSymbol) => (Platform.OS === 'ios' ? undefined : symbol);

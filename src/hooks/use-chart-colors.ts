// AI-generated (Claude)
// The charts' colours in light or in dark, as useTheme() gives the screens theirs.
import { ChartColors } from '@/constants/chart-theme';
import { useColorScheme } from '@/hooks/use-color-scheme';

export function useChartColors() {
  return ChartColors[useColorScheme() === 'dark' ? 'dark' : 'light'];
}

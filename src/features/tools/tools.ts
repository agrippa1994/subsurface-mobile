// AI-generated (Claude)
// What the Tools tab lists. A new tool is a route under src/app/(tabs)/tools/, its screen
// here, its words under `tools.<key>`, and one entry in this table.

import type { Href } from 'expo-router';

import type { SFSymbol } from '@/constants/symbols';

export const TOOL_GROUPS = [
  {
    title: 'gear.inventory',
    footer: undefined,
    tools: [
      { key: 'equipment', systemImage: 'bag.fill', href: '/tools/equipment' },
      { key: 'packing', systemImage: 'checklist', href: '/tools/packing' },
    ],
  },
  {
    title: 'toolsScreen.planning',
    footer: 'disclaimer.tools',
    tools: [
      { key: 'planner', systemImage: 'list.bullet.clipboard', href: '/tools/planner' },
      { key: 'gas', systemImage: 'cylinder.fill', href: '/tools/gas' },
      { key: 'nitrox', systemImage: 'percent', href: '/tools/nitrox' },
      { key: 'surfaceGf', systemImage: 'chart.line.downtrend.xyaxis', href: '/tools/surface-gf' },
    ],
  },
] as const satisfies readonly {
  title: string;
  footer: string | undefined;
  tools: readonly { key: string; systemImage: SFSymbol; href: Href }[];
}[];

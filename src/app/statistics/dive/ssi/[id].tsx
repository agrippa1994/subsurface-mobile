// AI-generated (Claude)
// The SSI sync of a dive, in the Statistics stack: Back returns there.
import { useLocalSearchParams } from 'expo-router';

import { SsiSyncScreen } from '@/features/ssi/ssi-sync-screen';

export default function SsiSyncRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <SsiSyncScreen diveId={Number(id)} />;
}

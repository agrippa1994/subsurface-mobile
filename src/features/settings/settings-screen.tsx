// AI-generated (Claude)
// Settings. Its sections have nothing to do with each other, so each reads and sets what it
// shows by itself.
import { NativeForm } from '@/components/native-rows';

import { AboutSection, ProblemsSection } from './about-sections';
import { GitSection, HealthSection, McpSection, SsiSection } from './connection-sections';
import {
  DecompressionSection,
  NewDivesSection,
  ProfileSection,
  UnitsSection,
} from './dive-sections';
import { LogbookSection, TransferSection } from './logbook-sections';

export function SettingsScreen() {
  return (
    <NativeForm>
      <UnitsSection />
      <DecompressionSection />
      <ProfileSection />
      <NewDivesSection />
      <LogbookSection />
      <TransferSection />
      <SsiSection />
      <GitSection />
      <HealthSection />
      <McpSection />
      <ProblemsSection />
      <AboutSection />
    </NativeForm>
  );
}

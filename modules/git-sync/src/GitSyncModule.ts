// AI-generated (Claude)
import { NativeModule, requireNativeModule } from 'expo';

declare class GitSyncModule extends NativeModule<{}> {
  generateKeyPair(): Promise<{ seed: string; publicKey: string; checkInt: number }>;
  /** Arguments and reply are JSON; see cpp/git-sync-call.h. */
  call(method: string, argsJson: string): Promise<string>;
}

export default requireNativeModule<GitSyncModule>('GitSync');

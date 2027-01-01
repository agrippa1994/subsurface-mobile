// AI-generated (Claude)
import { NativeModule, requireNativeModule } from 'expo';

type SsrfCoreEvents = { onCoreEvent: (event: { json: string }) => void };

declare class SsrfCoreModule extends NativeModule<SsrfCoreEvents> {
  dcCall(method: string, argsJson: string): string;
  replaceFile(from: string, to: string): void;
  /** Android only: copies a content:// file into the cache, returns its path. */
  copyContentUri?(uri: string): Promise<string>;
}

export default requireNativeModule<SsrfCoreModule>('SsrfCore');

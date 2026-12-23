// AI-generated (Claude)
import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';
import type { PhotoAsset } from '@/models/dive-photos';

export type Access = 'unknown' | 'full' | 'limited' | 'denied';
export type Photos = {
  access(request: boolean): Promise<Access>;
  lookup(ids: string[]): Promise<PhotoAsset[]>;
  manage(): Promise<void>;
  pick(single: boolean): Promise<PhotoAsset[]>;
  matches(start: number, end: number): Promise<PhotoAsset[]>;
  resolveCloudIDs?(ids: string[]): Promise<string[]>;
  resolve(id: string, cloud: boolean): Promise<PhotoAsset | null>;
  thumbnail(id: string): Promise<string | null>;
  open(id: string): Promise<boolean>;
};

export const photos =
  Platform.OS === 'ios' ? requireOptionalNativeModule<Photos>('DivePhotos') : null;

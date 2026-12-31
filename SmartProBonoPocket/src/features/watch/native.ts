import { requireNativeModule } from 'expo-modules-core';
import { Platform } from 'react-native';
import type { Inbox } from './importer.ts';

export type WatchStatus = { supported: boolean; paired: boolean; installed: boolean };
type PocketWatch = Inbox & {
  status(): WatchStatus;
  audioIds(): Promise<string[]>;
  /** Decrypts to one temporary file. Always follow with closeAudio. */
  openAudio(id: string): Promise<string>;
  closeAudio(): Promise<void>;
  deleteAudio(id: string): Promise<void>;
  addListener(event: 'onChange', listener: () => void): { remove(): void };
};
let native: PocketWatch | null = null;
if (Platform.OS === 'ios') {
  try { native = requireNativeModule<PocketWatch>('PocketWatch'); } catch { /* older native build */ }
}
export const pocketWatch = native;

import { requireNativeModule } from 'expo-modules-core';
import { Platform } from 'react-native';
import type { Candidate, ReviewTask } from './review';

type PocketIntelligence = {
  isModelAvailable(): boolean;
  selectHighlights(candidatesJSON: string, task: ReviewTask): Promise<number[]>;
  recognizeText(uri: string): Promise<string>;
};
let native: PocketIntelligence | null = null;
if (Platform.OS === 'ios') {
  try { native = requireNativeModule<PocketIntelligence>('PocketIntelligence'); } catch { /* older native build */ }
}
export const nativeScannerAvailable = () => native !== null;
export function onDeviceModelAvailable(): boolean {
  try { return native?.isModelAvailable() === true; } catch { return false; }
}
export async function selectOnDevice(candidates: Candidate[], task: ReviewTask): Promise<number[]> {
  if (!native || !onDeviceModelAvailable()) throw new Error('Model unavailable');
  return native.selectHighlights(JSON.stringify(candidates), task);
}
export async function recognizeDocument(uri: string): Promise<string> {
  if (!native) throw new Error('Scanner unavailable');
  return native.recognizeText(uri);
}

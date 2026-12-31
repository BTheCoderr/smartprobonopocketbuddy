import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { WatchCapture } from './contract.ts';
import { createImporter, type ImportSummary, type IncidentSink } from './importer.ts';
import { pocketWatch } from './native';

/** Time and length only, so a recording can be listed. Notes and locations are never kept here. */
const VOICE_KEY = '@smartpocketbuddy_watch_voice_v1';
export type WatchVoice = { id: string; capturedAt: string; timeZone: string; seconds: number };

/** Set by the encrypted incident store. Until then Watch records wait in the inbox. */
let sink: IncidentSink | null = null;
export function setWatchIncidentSink(next: IncidentSink | null): void { sink = next; void importFromWatch(); }

async function voiceIndex(): Promise<Record<string, WatchVoice>> {
  try { return JSON.parse((await AsyncStorage.getItem(VOICE_KEY)) ?? '{}'); } catch { return {}; }
}
async function rememberVoice({ id, capturedAt, timeZone, voice }: WatchCapture) {
  const index = await voiceIndex();
  await AsyncStorage.setItem(VOICE_KEY, JSON.stringify({ ...index, [id]: { id, capturedAt, timeZone, seconds: voice?.seconds ?? 0 } }));
}
const run = pocketWatch ? createImporter(pocketWatch, () => sink, rememberVoice) : null;

export async function importFromWatch(): Promise<ImportSummary> {
  try { return run ? await run() : { imported: 0, waiting: 0 }; } catch { return { imported: 0, waiting: 0 }; }
}
export async function listWatchVoice(): Promise<Array<Partial<WatchVoice> & { id: string }>> {
  if (!pocketWatch) return [];
  const [ids, index] = await Promise.all([pocketWatch.audioIds(), voiceIndex()]);
  return ids.map(id => index[id] ?? { id }).sort((a, b) => (b.capturedAt ?? '').localeCompare(a.capturedAt ?? ''));
}
export async function deleteWatchVoice(id: string): Promise<void> {
  await pocketWatch?.deleteAudio(id);
  const { [id]: _, ...rest } = await voiceIndex();
  await AsyncStorage.setItem(VOICE_KEY, JSON.stringify(rest));
}
export async function deleteAllWatchVoice(): Promise<void> {
  for (const { id } of await listWatchVoice()) await deleteWatchVoice(id);
}
/** Runs for the life of the app: at launch, when a delivery arrives, and on return to the foreground. */
export function startWatchImport(): () => void {
  if (!pocketWatch) return () => {};
  void importFromWatch();
  const delivery = pocketWatch.addListener('onChange', () => void importFromWatch());
  const state = AppState.addEventListener('change', s => { if (s === 'active') void importFromWatch(); });
  return () => { delivery.remove(); state.remove(); };
}

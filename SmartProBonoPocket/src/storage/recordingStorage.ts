import * as FileSystem from 'expo-file-system/legacy';
import { currentRecordingUri } from '../utils/recordingPath';
import { KEYS, privateStorage } from './privateData';
import { parseList } from './privateStorage';

const RECORDINGS_KEY = KEYS.recordings;
const MAX_RECORDINGS = 20;
let currentSessionUri: string | null = null;

export type RecordingShareStatus = 'saved' | 'shared' | 'deleted';

export interface RecordingMeta {
  id: string;
  uri: string;
  timestamp: string;
  durationSeconds: number;
  shareStatus?: RecordingShareStatus;
  scenario?: string;
  locationLink?: string;
  /** History event id when this file was saved as part of a session row. */
  eventId?: string;
  /** Live session engine id when saved during a visit. */
  liveSessionId?: string;
}

export function setCurrentSessionRecording(uri: string | null): void {
  currentSessionUri = uri;
}

export function getCurrentSessionRecording(): string | null {
  return currentSessionUri;
}

export function clearCurrentSessionRecording(): void {
  currentSessionUri = null;
}

export async function saveRecording(
  uri: string,
  durationSeconds: number,
  options?: {
    scenario?: string;
    locationLink?: string;
    shareStatus?: RecordingShareStatus;
    extension?: string;
    eventId?: string;
    liveSessionId?: string;
  }
): Promise<string> {
  const ext = options?.extension ?? (uri.toLowerCase().endsWith('.mp4') ? '.mp4' : '.m4a');
  const filename = `recording_${Date.now()}${ext}`;
  const destUri = `${FileSystem.documentDirectory}${filename}`;
  await FileSystem.copyAsync({ from: uri, to: destUri });
  const meta: RecordingMeta = {
    id: `rec_${Date.now()}`,
    uri: destUri,
    timestamp: new Date().toISOString(),
    durationSeconds,
    shareStatus: options?.shareStatus ?? 'saved',
    scenario: options?.scenario,
    locationLink: options?.locationLink,
    ...(options?.eventId ? { eventId: options.eventId } : {}),
    ...(options?.liveSessionId ? { liveSessionId: options.liveSessionId } : {}),
  };
  await changeRecordings((list) => [meta, ...list].slice(0, MAX_RECORDINGS));
  setCurrentSessionRecording(destUri);
  return destUri;
}

/** Attach a history event id to an existing saved recording row (same uri as in events). */
export async function updateRecordingEventLink(uri: string, eventId: string): Promise<void> {
  await changeRecordings((list) => list.map((r) => (r.uri === uri ? { ...r, eventId } : r)));
}

const parseRecordings = (raw: string | null) =>
  (parseList(raw) as RecordingMeta[]).map((r) => (typeof r?.uri === 'string' ? { ...r, uri: currentRecordingUri(r.uri, FileSystem.documentDirectory) } : r));
const changeRecordings = (change: (list: RecordingMeta[]) => RecordingMeta[]) =>
  privateStorage.update(RECORDINGS_KEY, (raw) => JSON.stringify(change(parseRecordings(raw))));

export async function getRecordings(): Promise<RecordingMeta[]> {
  try { return parseRecordings(await privateStorage.getItem(RECORDINGS_KEY)); } catch { return []; }
}

export async function clearRecordings(): Promise<void> {
  await privateStorage.setItem(RECORDINGS_KEY, '[]');
}

/** Remove a recording from the list by URI */
export async function removeRecordingByUri(uri: string): Promise<void> {
  await changeRecordings((list) => list.filter((r) => r.uri !== uri));
}

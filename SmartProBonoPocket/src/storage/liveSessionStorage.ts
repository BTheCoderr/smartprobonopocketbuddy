import type { LiveSessionRecord } from '../types/session';
import { KEYS, privateStorage } from './privateData';

const ACTIVE_KEY = KEYS.activeSession;

export async function getPersistedActiveSession(): Promise<LiveSessionRecord | null> {
  try {
    const raw = await privateStorage.getItem(ACTIVE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LiveSessionRecord;
    if (!parsed?.id || !Array.isArray(parsed.route)) return null;
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Records that a session is running so a crashed one can be noticed at the next launch. The route is
 * left out because nothing reads it back. This never rejects: a storage problem must not stop
 * someone from starting or ending a safety session.
 */
export async function persistActiveSession(session: LiveSessionRecord): Promise<void> {
  await privateStorage.setItem(ACTIVE_KEY, JSON.stringify({ ...session, route: [] })).catch(() => undefined);
}

export async function clearPersistedActiveSession(): Promise<void> {
  await privateStorage.removeItem(ACTIVE_KEY).catch(() => undefined);
}

/** Reads what the Watch sends. Writer: targets/watch/Core/WatchContract.swift. */
export type WatchCapture = {
  id: string;
  kind: 'traffic_stop' | 'accident' | 'family_exchange' | 'workplace' | 'other';
  capturedAt: string;
  timeZone: string;
  note: string;
  place?: { latitude: number; longitude: number; accuracy: number };
  voice?: { seconds: number };
};
/** Matches the incident shape of the encrypted store. */
export type WatchIncident = {
  id: string; type: WatchCapture['kind']; when: string; where: string; account: string; followUp: string;
  createdAt: string; updatedAt: string; origin: 'watch';
};

const KINDS = ['traffic_stop', 'accident', 'family_exchange', 'workplace', 'other'];
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const finite = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

export function parseCapture(raw: string): WatchCapture {
  const d: unknown = JSON.parse(raw);
  if (!isObject(d) || d.v !== 1) throw new Error('Unsupported Watch record.');
  const { id, kind, capturedAt, timeZone, note, place, voice } = d;
  if (typeof id !== 'string' || !UUID.test(id.toLowerCase())) throw new Error('Invalid Watch record ID.');
  if (typeof kind !== 'string' || !KINDS.includes(kind)) throw new Error('Unknown Watch record type.');
  if (typeof capturedAt !== 'string' || !Number.isFinite(Date.parse(capturedAt))) throw new Error('Invalid Watch record time.');
  if (typeof timeZone !== 'string' || typeof note !== 'string') throw new Error('Invalid Watch record.');
  const result: WatchCapture = { id: id.toLowerCase(), kind: kind as WatchCapture['kind'], capturedAt: new Date(capturedAt).toISOString(), timeZone, note: note.slice(0, 2000) };
  if (place !== undefined && place !== null) {
    if (!isObject(place) || !finite(place.latitude, -90, 90) || !finite(place.longitude, -180, 180) || !finite(place.accuracy, 0, 1e7)) throw new Error('Invalid Watch location.');
    result.place = { latitude: place.latitude, longitude: place.longitude, accuracy: place.accuracy };
  }
  if (voice !== undefined && voice !== null) {
    if (!isObject(voice) || !finite(voice.seconds, 0, 86400)) throw new Error('Invalid Watch recording.');
    result.voice = { seconds: voice.seconds };
  }
  return result;
}

export function clock(seconds: number): string {
  const s = Math.floor(seconds), pad = (n: number) => String(n).padStart(2, '0');
  const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60;
  return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`;
}

export function localTime(iso: string, timeZone: string): string {
  const options: Intl.DateTimeFormatOptions = { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit', timeZoneName: 'short' };
  try { return new Date(iso).toLocaleString('en-US', { ...options, timeZone }); }
  catch { return iso; }
}

/** Only restates what was captured. Text the user did not write is marked as added by PocketBuddy. */
export function toIncident(c: WatchCapture): WatchIncident {
  const added = [
    c.note ? '' : 'Moment marked on Apple Watch. No note was entered.',
    c.voice ? `Voice recording made on Apple Watch (${clock(c.voice.seconds)}).` : '',
  ].filter(Boolean);
  return {
    id: 'watch-' + c.id,
    type: c.kind,
    when: `${localTime(c.capturedAt, c.timeZone)} (Apple Watch clock)`,
    where: c.place ? `${c.place.latitude.toFixed(5)}, ${c.place.longitude.toFixed(5)} (within ${Math.ceil(c.place.accuracy)} m, Apple Watch)` : '',
    account: [c.note, added.length ? `[Added by PocketBuddy: ${added.join(' ')}]` : ''].filter(Boolean).join('\n\n'),
    followUp: '',
    createdAt: c.capturedAt,
    updatedAt: c.capturedAt,
    origin: 'watch',
  };
}

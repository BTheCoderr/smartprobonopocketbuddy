import type { Incident } from '../incidents/model.ts';
import { INCIDENT_TYPES } from '../incidents/model.ts';
import type { SafetyEvent } from '../../storage/eventStorage.ts';

/**
 * One saved record. `at` is always the device clock at the moment the record was created or saved.
 * The time a person typed for an event is free text, so it is shown as written and never used to sort.
 */
export type TimelineItem =
  | { key: string; kind: 'note'; at: string | null; title: string; note: Incident }
  | { key: string; kind: 'session'; at: string | null; title: string; session: SafetyEvent };
export type TimelineDay = { key: string; label: string; items: TimelineItem[] };

const SESSION_TITLES: Record<string, string> = {
  other: 'Safety session', travel: 'Travel session', kid_track: 'Kid Track session',
  pulled_over: 'Pulled over', stopped_questioned: 'Stopped and questioned', calling_police: 'Calling police',
};
export function sessionType(session: SafetyEvent): string {
  return SESSION_TITLES[session.scenario] ?? 'Session';
}
export function sessionTitle(session: SafetyEvent): string {
  return session.label?.trim() || sessionType(session);
}
const validDate = (iso: string): string | null => (Number.isFinite(Date.parse(iso)) ? iso : null);

/** Newest first. Records without a readable date go last rather than getting a guessed one. */
export function buildTimeline(notes: Incident[], sessions: SafetyEvent[]): TimelineItem[] {
  const items: TimelineItem[] = [
    ...notes.map((note): TimelineItem => ({ key: 'note:' + note.id, kind: 'note', at: validDate(note.createdAt), title: INCIDENT_TYPES[note.type].title, note })),
    ...sessions.map((session): TimelineItem => ({ key: 'session:' + session.id, kind: 'session', at: validDate(session.timestamp), title: sessionTitle(session), session })),
  ];
  const time = (item: TimelineItem) => (item.at === null ? -Infinity : Date.parse(item.at));
  return items.sort((a, b) => {
    const x = time(a), y = time(b);
    return x === y ? (a.key < b.key ? -1 : a.key > b.key ? 1 : 0) : y > x ? 1 : -1;
  });
}

const dayKey = (date: Date) => [date.getFullYear(), date.getMonth() + 1, date.getDate()].join('-');
export function groupByDay(items: TimelineItem[], now = new Date(), locale?: string): TimelineDay[] {
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  const days: TimelineDay[] = [];
  for (const item of items) {
    const date = item.at === null ? null : new Date(item.at);
    const key = date ? dayKey(date) : 'unknown';
    let day = days.find(d => d.key === key);
    if (!day) {
      const label = !date ? 'Date not recorded' : key === dayKey(now) ? 'Today' : key === dayKey(yesterday) ? 'Yesterday'
        : date.toLocaleDateString(locale, { weekday: 'long', month: 'long', day: 'numeric', ...(date.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) });
      day = { key, label, items: [] };
      days.push(day);
    }
    day.items.push(item);
  }
  return days;
}
export function timeOf(at: string | null, locale?: string): string {
  return at === null ? 'Time not recorded' : new Date(at).toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' });
}
export function fullDate(at: string | null, locale?: string): string {
  return at === null ? 'Not recorded' : new Date(at).toLocaleString(locale, { dateStyle: 'long', timeStyle: 'short' });
}
const isVideo = (uri: string) => /\.(mp4|mov|m4v)$/i.test(uri.split('?')[0]);
/** Says only what is stored with a session. */
export function sessionFacts(session: SafetyEvent): string[] {
  const facts: string[] = [];
  if (session.recordingUri) facts.push(isVideo(session.recordingUri) ? 'Video' : 'Audio');
  if (session.route?.length) facts.push(session.route.length === 1 ? '1 location point' : session.route.length + ' location points');
  else if (session.locationLink) facts.push('Location');
  return facts;
}
/** The first line a person wrote, cut only for display. The full note is always kept and opens on tap. */
export function noteExcerpt(note: Incident, length = 90): string {
  const line = note.account.split('\n').find(part => part.trim())?.trim() ?? '';
  const characters = [...line];
  return characters.length > length ? characters.slice(0, length - 1).join('').trimEnd() + '…' : line;
}

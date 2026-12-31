import { decodeRecord, MAX_RECORDS, type Incident } from '../incidents/model.ts';
import type { VaultContents } from '../incidents/store.ts';
import type { KeyValueStorage } from '../../storage/privateStorage.ts';

type Json = Record<string, unknown>;
type Contact = { name: string; phone: string };
export type BackupKeys = { contact: string; additionalContacts: string; medicalNotes: string; kidSchedule: string; events: string };
export type BackupData = {
  createdAt: string;
  incidents: Incident[];
  contact: Contact | null;
  additionalContacts: Contact[];
  medicalNotes: string | null;
  kidSchedule: Json | null;
  events: Json[];
};
export type Part = 'contact' | 'additionalContacts' | 'medicalNotes' | 'kidSchedule' | 'events';
export type RestoreResult = {
  notesAdded: number;
  notesUpdated: number;
  sessionsAdded: number;
  /** Sessions that did not fit, because the app keeps only the most recent ones. */
  sessionsSkipped: number;
  restored: Part[];
  /** Already on this iPhone with different contents, so left alone. */
  kept: Part[];
};
type Notes = { list(): Promise<VaultContents>; restore(records: Incident[]): Promise<{ added: number; updated: number }> };

/** Anyone who gets the file can guess at the password offline, so a short one is not enough. */
export const MIN_PASSWORD = 10;
export const PART_NAMES: Record<Part, string> = {
  contact: 'emergency contact', additionalContacts: 'other trusted contacts', medicalNotes: 'medical notes', kidSchedule: 'kid schedule', events: 'session history',
};

const isObject = (v: unknown): v is Json => !!v && typeof v === 'object' && !Array.isArray(v);
const isDamage = (error: unknown) => error instanceof SyntaxError || error instanceof TypeError
  || ['VAULT_CORRUPT', 'VAULT_KEY_MISMATCH'].includes((error as { code?: string } | null)?.code ?? '');
const unsupported = () => Object.assign(new Error('Backup contents are not supported.'), { code: 'BACKUP_UNSUPPORTED' });

function toContact(v: unknown): Contact {
  if (!isObject(v) || typeof v.phone !== 'string' || !v.phone.trim()) throw new TypeError('Invalid contact.');
  return { name: typeof v.name === 'string' ? v.name : '', phone: v.phone };
}
function toEvent(v: unknown): Json {
  if (!isObject(v) || typeof v.id !== 'string' || typeof v.timestamp !== 'string') throw new TypeError('Invalid session.');
  // Recording files are not in the backup, so a link to one would be broken.
  const { recordingUri, ...event } = v;
  return event;
}
function toList<T>(v: unknown, item: (v: unknown) => T): T[] {
  if (!Array.isArray(v)) throw new TypeError('Invalid list.');
  return v.map(item);
}
const toObject = (v: unknown): Json => { if (!isObject(v)) throw new TypeError('Invalid data.'); return v; };

const byDate = (a: Json, b: Json) => Date.parse(b.timestamp as string) - Date.parse(a.timestamp as string);

export function encodeBackup(data: BackupData): string {
  return JSON.stringify({ version: 1, ...data });
}
/** Checks everything before a restore writes anything. */
export function decodeBackup(text: string): BackupData {
  try {
    const d = toObject(JSON.parse(text));
    if (d.version !== 1 || typeof d.createdAt !== 'string' || !Number.isFinite(Date.parse(d.createdAt))) throw unsupported();
    const incidents = toList(d.incidents, decodeRecord);
    const ids = new Set(incidents.map(r => r.id));
    if (incidents.length > MAX_RECORDS || ids.size !== incidents.length || [...ids].some(id => !/^[A-Za-z0-9_-]{1,100}$/.test(id))) throw unsupported();
    if (d.medicalNotes !== null && typeof d.medicalNotes !== 'string') throw unsupported();
    return {
      createdAt: d.createdAt, incidents,
      contact: d.contact === null ? null : toContact(d.contact),
      additionalContacts: toList(d.additionalContacts, toContact),
      medicalNotes: d.medicalNotes,
      kidSchedule: d.kidSchedule === null ? null : toObject(d.kidSchedule),
      events: toList(d.events, toEvent),
    };
  } catch { throw unsupported(); }
}

export function passwordProblem(password: string, repeated: string): string | null {
  if (password.length < MIN_PASSWORD) return `Use at least ${MIN_PASSWORD} characters. A few unrelated words work well.`;
  if (password !== repeated) return 'The two passwords are different.';
  return null;
}

export function createBackup(notes: Notes, storage: KeyValueStorage, keys: BackupKeys, maxEvents: number, now = () => new Date()) {
  /** Damaged data gives `damaged`. Any other failure rejects, because the data may open later. */
  async function read<T>(key: string, parse: (raw: string) => T): Promise<{ value: T | null; damaged: boolean }> {
    try {
      const raw = await storage.getItem(key);
      return { value: raw === null ? null : parse(raw), damaged: false };
    } catch (error) { if (isDamage(error)) return { value: null, damaged: true }; throw error; }
  }
  const readers = {
    contact: () => read(keys.contact, raw => toContact(JSON.parse(raw))),
    additionalContacts: () => read(keys.additionalContacts, raw => toList(JSON.parse(raw), toContact)),
    medicalNotes: () => read(keys.medicalNotes, raw => raw),
    kidSchedule: () => read(keys.kidSchedule, raw => toObject(JSON.parse(raw))),
    /** Whole rows, so that a restore never strips recording links from sessions already here. */
    events: () => read(keys.events, raw => toList(JSON.parse(raw), v => { toEvent(v); return v as Json; })),
  };

  return {
    /** `missing` names saved data that is damaged and so is not in the backup. The user must be told. */
    async collect(): Promise<{ data: BackupData; missing: string[] }> {
      const saved = await notes.list();
      if (saved.unreadable > 0) throw Object.assign(new Error('Some notes could not be read.'), { code: 'VAULT_IO' });
      const missing: string[] = [];
      const damaged = saved.damaged.length;
      if (damaged > 0) missing.push(damaged === 1 ? '1 damaged incident note' : `${damaged} damaged incident notes`);
      if (saved.legacyUnreadable) missing.push('older incident notes');
      const use = async <T>(part: Part, reader: () => Promise<{ value: T | null; damaged: boolean }>) => {
        const result = await reader();
        if (result.damaged) missing.push(PART_NAMES[part]);
        return result.value;
      };
      const data: BackupData = {
        createdAt: now().toISOString(),
        incidents: saved.records,
        contact: await use('contact', readers.contact),
        additionalContacts: await use('additionalContacts', readers.additionalContacts) ?? [],
        medicalNotes: await use('medicalNotes', readers.medicalNotes),
        kidSchedule: await use('kidSchedule', readers.kidSchedule),
        events: (await use('events', readers.events) ?? []).map(toEvent),
      };
      return { data, missing };
    },

    /**
     * Adds what this iPhone does not have. It never replaces readable contacts or notes with older
     * ones: swapping in an outdated emergency contact could send a message to the wrong person.
     * Safe to run again after an interruption.
     */
    async restore(data: BackupData): Promise<RestoreResult> {
      const saved = await notes.restore(data.incidents);
      const result: RestoreResult = { notesAdded: saved.added, notesUpdated: saved.updated, sessionsAdded: 0, sessionsSkipped: 0, restored: [], kept: [] };
      const fill = async (part: Exclude<Part, 'events'>, isEmpty: (v: unknown) => boolean) => {
        const incoming = data[part];
        if (incoming === null || isEmpty(incoming)) return;
        const current = (await readers[part]()).value;
        if (current !== null && !isEmpty(current)) {
          if (JSON.stringify(current) !== JSON.stringify(incoming)) result.kept.push(part);
          return;
        }
        await storage.setItem(keys[part], typeof incoming === 'string' ? incoming : JSON.stringify(incoming));
        result.restored.push(part);
      };
      const never = () => false;
      await fill('contact', never);
      await fill('additionalContacts', v => (v as Contact[]).length === 0);
      await fill('medicalNotes', v => v === '');
      await fill('kidSchedule', never);

      if (data.events.length > 0) {
        const merge = (current: Json[]) => {
          const known = new Set(current.map(e => e.id));
          const incoming = data.events.filter(e => !known.has(e.id)).sort(byDate);
          const added = incoming.slice(0, Math.max(0, maxEvents - current.length));
          result.sessionsAdded = added.length;
          result.sessionsSkipped = incoming.length - added.length;
          return JSON.stringify([...current, ...added].sort(byDate));
        };
        // One step, so a session that ends during the restore is not lost.
        if ((await readers.events()).damaged) await storage.setItem(keys.events, merge([]));
        else await storage.update(keys.events, raw => merge(raw === null ? [] : JSON.parse(raw) as Json[]));
      }
      return result;
    },
  };
}

const count = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;
const sentence = (names: string[]) => { const text = names.join(', '); return text.charAt(0).toUpperCase() + text.slice(1); };

export function describeBackup(data: BackupData): string {
  const contacts = (data.contact ? 1 : 0) + data.additionalContacts.length;
  return sentence([
    count(data.incidents.length, 'incident note'), count(contacts, 'contact'), count(data.events.length, 'past session'),
    ...(data.medicalNotes ? ['medical notes'] : []), ...(data.kidSchedule ? ['kid schedule'] : []),
  ]) + '.';
}
export function describeResult(r: RestoreResult): string {
  const added = [
    ...(r.notesAdded ? [count(r.notesAdded, 'incident note')] : []), ...(r.notesUpdated ? [count(r.notesUpdated, 'newer version') + ' of notes'] : []),
    ...(r.sessionsAdded ? [count(r.sessionsAdded, 'past session')] : []), ...r.restored.map(part => PART_NAMES[part]),
  ];
  return [
    added.length ? `Restored: ${added.join(', ')}.` : 'Everything in this backup was already on this iPhone.',
    ...(r.kept.length ? [`Kept what is already on this iPhone: ${r.kept.map(part => PART_NAMES[part]).join(', ')}.`] : []),
    ...(r.sessionsSkipped ? [`${count(r.sessionsSkipped, 'older session')} did not fit in the history.`] : []),
  ].join('\n\n');
}
const PROBLEMS: Record<string, string> = {
  BACKUP_PASSWORD: 'That password does not open this backup. Check capital letters and spaces, then try again.',
  BACKUP_DAMAGED: 'This backup file is damaged and cannot be opened. If you saved another copy, try that one.',
  BACKUP_UNKNOWN: 'This file is not a backup from this app.',
  BACKUP_UNSUPPORTED: 'This backup was made by a different version of the app. Update the app, then try again.',
  VAULT_FULL: 'There is not enough room for these notes. Delete notes you no longer need, then try again.',
  VAULT_LOCKED: 'Unlock your iPhone, then try again.',
  VAULT_UNAVAILABLE: 'Backups need the latest version of the app.',
};
export function backupProblem(error: unknown, fallback: string): string {
  return PROBLEMS[(error as { code?: string } | null)?.code ?? ''] ?? fallback;
}

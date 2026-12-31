export const INCIDENT_TYPES = {
  traffic_stop: { title: 'Traffic stop', prompts: ['Location and approximate time', 'What you personally observed', 'Names or identifiers if available', 'Documents received and next steps'] },
  accident: { title: 'Accident', prompts: ['Location and approximate time', 'Vehicles or property involved', 'Witnesses and contact details if voluntarily provided', 'Insurance or report information'] },
  family_exchange: { title: 'Family exchange', prompts: ['Scheduled and actual time', 'Agreed location', 'Neutral observations', 'Follow-up arrangements'] },
  workplace: { title: 'Workplace incident', prompts: ['Location and approximate time', 'Direct observations', 'Witnesses or records', 'Follow-up or reporting steps'] },
  other: { title: 'Other incident', prompts: ['Location and approximate time', 'What you personally observed', 'Relevant records or witnesses', 'Follow-up actions'] },
} as const;
export type IncidentType = keyof typeof INCIDENT_TYPES;
export type Draft = { type: IncidentType; when: string; where: string; account: string; followUp: string };
export type Incident = Draft & { id: string; createdAt: string; updatedAt: string };
export const MAX_RECORDS = 200;
export const LIMITS = { when: 200, where: 500, account: 4000, followUp: 2000 } as const;
export const STORAGE_KEY = '@smartpocketbuddy_incidents_v1';
export function blankDraft(type: IncidentType): Draft {
  return { type, when: '', where: '', account: '', followUp: '' };
}
const isType = (v: unknown): v is IncidentType => typeof v === 'string' && Object.prototype.hasOwnProperty.call(INCIDENT_TYPES, v);
function object(v: unknown): Record<string, unknown> {
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error('Invalid incident data.');
  return v as Record<string, unknown>;
}
export function normalizeDraft(input: unknown): Draft {
  const d = object(input);
  if (!isType(d.type)) throw new Error('Choose an incident type.');
  const fields = {} as Omit<Draft, 'type'>;
  for (const key of Object.keys(LIMITS) as Array<keyof typeof LIMITS>) {
    const value = d[key];
    if (typeof value !== 'string' || value.length > LIMITS[key]) throw new Error('Invalid or oversized field.');
    fields[key] = value.trim();
  }
  if (!fields.account) throw new Error('Add a short account of what happened.');
  return { type: d.type, ...fields };
}
function isTimestamp(v: unknown): v is string {
  return typeof v === 'string' && Number.isFinite(Date.parse(v)) && new Date(v).toISOString() === v;
}
export function decodeRecords(raw: string | null): Incident[] {
  if (raw === null) return [];
  const data = object(JSON.parse(raw));
  if (data.version !== 1 || !Array.isArray(data.records) || data.records.length > MAX_RECORDS) throw new Error('Unsupported incident storage.');
  const seen = new Set<string>();
  return data.records.map((value: unknown) => {
    const r = object(value);
    const draft = normalizeDraft(r);
    if (typeof r.id !== 'string' || !r.id || seen.has(r.id) || !isTimestamp(r.createdAt) || !isTimestamp(r.updatedAt) || r.updatedAt < r.createdAt) throw new Error('Invalid incident metadata.');
    seen.add(r.id);
    return { ...draft, id: r.id, createdAt: r.createdAt, updatedAt: r.updatedAt };
  });
}
export function reportText(r: Incident): string {
  return [
    'SmartProBono • User-prepared incident notes',
    INCIDENT_TYPES[r.type].title,
    'Event time (user supplied): ' + (r.when || 'Not entered'),
    'Location (user supplied): ' + (r.where || 'Not entered'),
    'User account:\n' + r.account,
    'Follow-up (user supplied):\n' + (r.followUp || 'Not entered'),
    'Record created (device clock): ' + r.createdAt,
    'Last edited (device clock): ' + r.updatedAt,
    'This report contains user-supplied information, not independent verification or legal advice.',
  ].join('\n\n');
}
type Storage = { getItem(key: string): Promise<string | null>; setItem(key: string, value: string): Promise<void> };
export function createIncidentStore(storage: Storage, now = () => new Date(), makeId = () => Date.now().toString(36) + '-' + Math.random().toString(36).slice(2)) {
  let tail: Promise<unknown> = Promise.resolve();
  const list = async () => decodeRecords(await storage.getItem(STORAGE_KEY));
  function serialize<T>(work: () => Promise<T>): Promise<T> {
    const next = tail.then(work);
    tail = next.catch(() => undefined);
    return next;
  }
  async function write(records: Incident[]) {
    await storage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, records }));
  }
  return {
    list: () => serialize(list),
    save: (draft: Draft, id?: string) => serialize(async () => {
      const clean = normalizeDraft(draft);
      const records = await list();
      const old = id ? records.find(r => r.id === id) : undefined;
      if (id && !old) throw new Error('This record no longer exists.');
      if (!old && records.length >= MAX_RECORDS) throw new Error('Record limit reached. Export or delete an existing record.');
      const key = old?.id ?? makeId();
      if (!old && (!key || records.some(r => r.id === key))) throw new Error('Could not allocate a record ID.');
      const stamp = now().toISOString();
      const record = { ...clean, id: key, createdAt: old?.createdAt ?? stamp, updatedAt: old && old.updatedAt > stamp ? old.updatedAt : stamp };
      await write([record, ...records.filter(r => r.id !== key)]);
      return record;
    }),
    remove: (id: string) => serialize(async () => {
      const records = await list();
      await write(records.filter(r => r.id !== id));
    }),
  };
}

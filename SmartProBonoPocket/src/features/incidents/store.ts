import { decodeRecord, decodeRecords, LEGACY_STORAGE_KEY, MAX_RECORDS, normalizeDraft, type Draft, type Incident } from './model.ts';

export type VaultEntry = { name: string; text?: string; error?: string; recovered: boolean };
/** Encrypted storage. Every method rejects when encryption is unavailable; there is no plaintext path. */
export type VaultPort = {
  status(): Promise<'present' | 'none' | 'missing' | 'locked'>;
  names(collection: string): Promise<string[]>;
  write(collection: string, name: string, text: string): Promise<void>;
  read(collection: string, name: string): Promise<VaultEntry>;
  readAll(collection: string): Promise<VaultEntry[]>;
  remove(collection: string, name: string): Promise<void>;
  destroy(): Promise<void>;
};
export type LegacyStorage = { getItem(key: string): Promise<string | null>; removeItem(key: string): Promise<void> };
export type VaultContents = {
  records: Incident[];
  /** Records whose saved copies are damaged or sealed with another key. Kept until the user deletes them. */
  damaged: string[];
  /** Records that hit a storage error and may open later. Never offer to delete these. */
  unreadable: number;
  /** Records restored from their second copy during this read. */
  recovered: number;
  /** Older unencrypted notes that could not be read. They are left exactly as they were. */
  legacyUnreadable: boolean;
};
export type ImportResult = 'imported' | 'duplicate' | 'deleted';

export const INCIDENTS = 'incidents';
/** IDs of deleted Watch incidents, so a repeated delivery cannot bring one back. */
export const DELETED = 'deleted';

const encode = (record: Incident) => JSON.stringify({ version: 1, record });
function decode(entry: VaultEntry): Incident {
  if (entry.error || entry.text === undefined) throw Object.assign(new Error('Record cannot be opened.'), { code: entry.error });
  const data = JSON.parse(entry.text) as { version?: unknown; record?: unknown } | null;
  if (!data || data.version !== 1) throw new Error('Unsupported record version.');
  const record = decodeRecord(data.record);
  if (record.id !== entry.name) throw new Error('Record ID does not match.');
  return record;
}

export function createIncidentStore(
  vault: VaultPort,
  legacy: LegacyStorage,
  now = () => new Date(),
  makeId = () => Date.now().toString(36) + '-' + Math.random().toString(36).slice(2),
) {
  let tail: Promise<unknown> = Promise.resolve();
  let migrated = false;
  let legacyUnreadable = false;

  function serialize<T>(work: () => Promise<T>): Promise<T> {
    const next = tail.then(work);
    tail = next.catch(() => undefined);
    return next;
  }
  /** Writes, reads back and compares, so success always means a readable sealed copy exists. */
  async function put(record: Incident) {
    const text = encode(record);
    await vault.write(INCIDENTS, record.id, text);
    if ((await vault.read(INCIDENTS, record.id)).text !== text) throw new Error('Saved record could not be verified.');
  }
  /**
   * Plaintext is deleted only after every record is sealed and verified. If any step fails, the next
   * call starts again, and nothing else runs until it finishes. That stops a half-finished
   * migration from restoring a record that was deleted or edited in the meantime.
   */
  async function migrate() {
    if (migrated) return;
    const raw = await legacy.getItem(LEGACY_STORAGE_KEY);
    if (raw !== null) {
      let records: Incident[] | null = null;
      try { records = decodeRecords(raw); } catch { legacyUnreadable = true; }
      if (records) {
        const present = new Set(await vault.names(INCIDENTS));
        for (const record of records) {
          if (present.has(record.id)) {
            try {
              const sealed = decode(await vault.read(INCIDENTS, record.id));
              if (sealed.updatedAt > record.updatedAt || encode(sealed) === encode(record)) continue;
            }
            catch (error) {
              const code = (error as { code?: string }).code;
              if (code && code !== 'VAULT_CORRUPT') throw error;
            }
          }
          await put(record);
        }
        await legacy.removeItem(LEGACY_STORAGE_KEY);
        if (await legacy.getItem(LEGACY_STORAGE_KEY) !== null) throw new Error('Old notes could not be removed.');
      }
    }
    migrated = true;
  }
  const ready = <T>(work: () => Promise<T>) => serialize(async () => { await migrate(); return work(); });
  function requireSpace(names: string[]) {
    if (names.length >= MAX_RECORDS) throw Object.assign(new Error('Record limit reached. Export or delete an existing record.'), { code: 'VAULT_FULL' });
  }

  return {
    /** Finishes migration early, so older plaintext does not wait for the notes screen to open. */
    prepare: (): Promise<void> => ready(async () => undefined),
    list: (): Promise<VaultContents> => ready(async () => {
      const contents: VaultContents = { records: [], damaged: [], unreadable: 0, recovered: 0, legacyUnreadable };
      for (const entry of await vault.readAll(INCIDENTS)) {
        try { contents.records.push(decode(entry)); if (entry.recovered) contents.recovered += 1; }
        catch { if (entry.error === 'VAULT_IO') contents.unreadable += 1; else contents.damaged.push(entry.name); }
      }
      contents.records.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0));
      return contents;
    }),
    save: (draft: Draft, id?: string): Promise<Incident> => ready(async () => {
      const clean = normalizeDraft(draft);
      const names = await vault.names(INCIDENTS);
      let old: Incident | undefined;
      if (id) {
        if (!names.includes(id)) throw new Error('This record no longer exists.');
        old = decode(await vault.read(INCIDENTS, id));
      } else requireSpace(names);
      const key = old?.id ?? makeId();
      if (!old && (!key || names.includes(key))) throw new Error('Could not allocate a record ID.');
      const stamp = now().toISOString();
      const record: Incident = {
        ...clean, id: key, createdAt: old?.createdAt ?? stamp,
        updatedAt: old && old.updatedAt > stamp ? old.updatedAt : stamp,
        ...(old?.origin ? { origin: old.origin } : {}),
      };
      await put(record);
      return record;
    }),
    /** Safe to repeat. Acknowledge the sender only when this resolves; a rejection means nothing was confirmed. */
    importIncident: (incident: Incident): Promise<ImportResult> => ready(async () => {
      const record = decodeRecord({ ...incident, origin: 'watch' });
      if ((await vault.names(DELETED)).includes(record.id)) return 'deleted';
      const names = await vault.names(INCIDENTS);
      if (names.includes(record.id)) {
        decode(await vault.read(INCIDENTS, record.id));
        return 'duplicate';
      }
      requireSpace(names);
      await put(record);
      return 'imported';
    }),
    /**
     * Adds records from a backup. A readable note on this iPhone is replaced only by a newer version
     * of the same note, and nothing is removed. Rejects before writing if the result would not fit.
     */
    restore: (records: Incident[]): Promise<{ added: number; updated: number }> => ready(async () => {
      const present = new Map<string, Incident | null>();
      for (const entry of await vault.readAll(INCIDENTS)) {
        if (entry.error === 'VAULT_IO') throw Object.assign(new Error('Saved notes could not be read.'), { code: entry.error });
        try { present.set(entry.name, decode(entry)); } catch { present.set(entry.name, null); }
      }
      if (new Set([...present.keys(), ...records.map(r => r.id)]).size > MAX_RECORDS) throw Object.assign(new Error('Record limit reached.'), { code: 'VAULT_FULL' });
      const result = { added: 0, updated: 0 };
      for (const record of records) {
        const current = present.get(record.id);
        if (current && current.updatedAt >= record.updatedAt) continue;
        await put(record);
        if (current) result.updated += 1; else result.added += 1;
      }
      return result;
    }),
    remove: (id: string): Promise<void> => ready(async () => {
      let fromWatch = true;
      try { fromWatch = decode(await vault.read(INCIDENTS, id)).origin === 'watch'; } catch { /* Damaged records must stay deletable. */ }
      // Best effort: a full disk must not stop someone from deleting a record.
      if (fromWatch) await vault.write(DELETED, id, '1').catch(() => undefined);
      await vault.remove(INCIDENTS, id);
      if ((await vault.names(INCIDENTS)).includes(id)) throw new Error('Record could not be deleted.');
    }),
    /**
     * Starts a new vault after the key is lost. Refuses while a key exists. Older plaintext notes
     * from an unfinished migration are kept and sealed again.
     */
    resetAfterKeyLoss: (): Promise<void> => serialize(async () => {
      if (await vault.status() !== 'missing') throw new Error('The vault key is not missing.');
      await vault.destroy();
      migrated = false;
    }),
    /** Deletes every incident, any older plaintext notes, and the encryption key. */
    eraseAll: (): Promise<void> => serialize(async () => {
      await legacy.removeItem(LEGACY_STORAGE_KEY);
      await vault.destroy();
      legacyUnreadable = false;
    }),
  };
}

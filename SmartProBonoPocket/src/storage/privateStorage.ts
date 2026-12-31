import type { LegacyStorage, VaultPort } from '../features/incidents/store.ts';

export type KeyValueStorage = {
  /** null means nothing is saved. Rejects when saved data exists but cannot be opened. */
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
  /** Read, change and write as one step. A failed read rejects before anything is overwritten. */
  update(key: string, change: (current: string | null) => string): Promise<void>;
};

export const PERSONAL = 'personal';
const nameFor = (key: string) => key.replace(/[^A-Za-z0-9_-]/g, '');
const isDamage = (error: unknown) => ['VAULT_CORRUPT', 'VAULT_KEY_MISMATCH'].includes((error as { code?: string } | null)?.code ?? '');

/** Encrypted key-value storage. Older plaintext values are sealed and verified, then deleted, on first use. */
export function createPrivateStorage(vault: Pick<VaultPort, 'names' | 'read' | 'write' | 'remove'>, legacy: LegacyStorage) {
  let tail: Promise<unknown> = Promise.resolve();
  const migrated = new Set<string>();

  function serialize<T>(work: () => Promise<T>): Promise<T> {
    const next = tail.then(work);
    tail = next.catch(() => undefined);
    return next;
  }
  async function read(key: string): Promise<string | null> {
    const name = nameFor(key);
    if (!(await vault.names(PERSONAL)).includes(name)) return null;
    const entry = await vault.read(PERSONAL, name);
    if (entry.text === undefined) throw Object.assign(new Error('Saved data cannot be opened.'), { code: entry.error });
    return entry.text;
  }
  async function write(key: string, value: string) {
    await vault.write(PERSONAL, nameFor(key), value);
    if (await read(key) !== value) throw new Error('Saved data could not be verified.');
  }
  async function migrate(key: string) {
    if (migrated.has(key)) return;
    const old = await legacy.getItem(key);
    if (old !== null) {
      let sealed: string | null = null;
      // A sealed copy means an earlier migration stopped before deleting the plaintext.
      try { sealed = await read(key); } catch (error) { if (!isDamage(error)) throw error; }
      if (sealed === null) await write(key, old);
      await legacy.removeItem(key);
      if (await legacy.getItem(key) !== null) throw new Error('Old data could not be removed.');
    }
    migrated.add(key);
  }
  const ready = <T>(key: string, work: () => Promise<T>) => serialize(async () => { await migrate(key); return work(); });

  const storage: KeyValueStorage = {
    getItem: key => ready(key, () => read(key)),
    setItem: (key, value) => ready(key, () => write(key, value)),
    removeItem: key => ready(key, () => vault.remove(PERSONAL, nameFor(key))),
    update: (key, change) => ready(key, async () => write(key, change(await read(key)))),
  };
  return {
    ...storage,
    /** Migrates every key and returns the ones whose saved data is damaged for good. Rejects on other errors. */
    async inspect(keys: string[], isValid: (key: string, value: string) => boolean): Promise<string[]> {
      const damaged: string[] = [];
      for (const key of keys) {
        try {
          const value = await storage.getItem(key);
          if (value !== null && !isValid(key, value)) damaged.push(key);
        } catch (error) { if (isDamage(error)) damaged.push(key); else throw error; }
      }
      return damaged;
    },
    /** Runs a store-wide reset in order with other work. Plaintext not yet migrated is kept and sealed again. */
    reset: (destroy: () => Promise<void>) => serialize(async () => { await destroy(); migrated.clear(); }),
  };
}

/** Parses a saved list. Anything else rejects, so callers cannot mistake it for an empty list and overwrite it. */
export function parseList(raw: string | null): unknown[] {
  if (raw === null) return [];
  const list: unknown = JSON.parse(raw);
  if (!Array.isArray(list)) throw new Error('Saved list has an unknown format.');
  return list;
}

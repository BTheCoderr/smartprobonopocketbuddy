import { KEYS, privateStorage } from './privateData';
import { parseList } from './privateStorage';

const EMERGENCY_CONTACT_KEY = KEYS.contact;
const SECONDARY_CONTACT_KEY = KEYS.secondaryContact;
const ADDITIONAL_CONTACTS_KEY = KEYS.additionalContacts;
const MEDICAL_NOTES_KEY = KEYS.medicalNotes;

/** Max additional contacts after primary (Trusted Circle). */
export const MAX_ADDITIONAL_CONTACTS = 5;

export interface StoredContact {
  name: string;
  phone: string;
}

export function normalizePhoneDigits(phone: string): string {
  return phone.replace(/\D/g, '');
}

/** Primary only. Share / auto-share flows use this for dialog titles (one system sheet, one named recipient); SMS alerts use `getAlertPhoneNumbers()`. */
export async function getEmergencyContact(): Promise<StoredContact | null> {
  try { return await loadEmergencyContact(); } catch { return null; }
}

/** Rejects when a contact is saved but cannot be opened. */
export async function loadEmergencyContact(): Promise<StoredContact | null> {
  const raw = await privateStorage.getItem(EMERGENCY_CONTACT_KEY);
  return raw ? JSON.parse(raw) : null;
}

/**
 * Whether a session can start without asking for a contact first. A contact that is saved but cannot
 * be opened counts: sending someone to the contact form would stop them from starting a session.
 */
export async function hasEmergencyContact(): Promise<boolean> {
  try { return (await loadEmergencyContact()) !== null; } catch { return true; }
}

export async function saveEmergencyContact(contact: StoredContact): Promise<void> {
  await privateStorage.setItem(EMERGENCY_CONTACT_KEY, JSON.stringify(contact));
}

/** One-time migration: legacy single secondary → additional array. */
async function ensureAdditionalContactsMigrated(): Promise<void> {
  const has = await privateStorage.getItem(ADDITIONAL_CONTACTS_KEY);
  if (has !== null) return;

  const legacyRaw = await privateStorage.getItem(SECONDARY_CONTACT_KEY);
  if (!legacyRaw) {
    await privateStorage.setItem(ADDITIONAL_CONTACTS_KEY, '[]');
    return;
  }
  try {
    const legacy = JSON.parse(legacyRaw) as StoredContact;
    if (legacy?.phone?.trim()) {
      await privateStorage.setItem(ADDITIONAL_CONTACTS_KEY, JSON.stringify([legacy]));
    } else {
      await privateStorage.setItem(ADDITIONAL_CONTACTS_KEY, '[]');
    }
  } catch {
    await privateStorage.setItem(ADDITIONAL_CONTACTS_KEY, '[]');
  }
  await privateStorage.removeItem(SECONDARY_CONTACT_KEY);
}

/** Additional trusted contacts after primary, in priority order (max 5). */
export async function getAdditionalContacts(): Promise<StoredContact[]> {
  try { return await loadAdditionalContacts(); } catch { return []; }
}

/** Rejects when contacts are saved but cannot be opened. */
export async function loadAdditionalContacts(): Promise<StoredContact[]> {
  await ensureAdditionalContactsMigrated();
  return (parseList(await privateStorage.getItem(ADDITIONAL_CONTACTS_KEY)) as StoredContact[])
    .slice(0, MAX_ADDITIONAL_CONTACTS)
    .filter((c) => c && typeof c.phone === 'string' && c.phone.trim().length > 0)
    .map((c) => ({
      name: typeof c.name === 'string' ? c.name : '',
      phone: c.phone.trim(),
    }));
}

export async function saveAdditionalContacts(contacts: StoredContact[]): Promise<void> {
  const trimmed = contacts
    .slice(0, MAX_ADDITIONAL_CONTACTS)
    .map((c) => ({ name: (c.name ?? '').trim(), phone: (c.phone ?? '').trim() }))
    .filter((c) => c.phone.length > 0);
  await privateStorage.setItem(ADDITIONAL_CONTACTS_KEY, JSON.stringify(trimmed));
}

/** @deprecated Prefer getAdditionalContacts(); returns first additional if present. */
export async function getSecondaryContact(): Promise<StoredContact | null> {
  const add = await getAdditionalContacts();
  return add[0] ?? null;
}

/** @deprecated Prefer saveAdditionalContacts(); updates first additional slot only. */
export async function saveSecondaryContact(contact: StoredContact | null): Promise<void> {
  const existing = await loadAdditionalContacts();
  if (contact?.phone?.trim()) {
    await saveAdditionalContacts([contact, ...existing.slice(1)]);
  } else {
    await saveAdditionalContacts(existing.slice(1));
  }
}

export async function getMedicalNotes(): Promise<string> {
  try { return await loadMedicalNotes(); } catch { return ''; }
}

/** Rejects when notes are saved but cannot be opened. */
export async function loadMedicalNotes(): Promise<string> {
  return (await privateStorage.getItem(MEDICAL_NOTES_KEY)) ?? '';
}

export async function saveMedicalNotes(notes: string): Promise<void> {
  if (notes.trim()) {
    await privateStorage.setItem(MEDICAL_NOTES_KEY, notes.trim());
  } else {
    await privateStorage.removeItem(MEDICAL_NOTES_KEY);
  }
}

/**
 * Phone numbers for SMS alerts in priority order: primary first, then additional contacts.
 * Deduplicates by normalized digits; first occurrence wins.
 * (Share UI stays primary-only via `getEmergencyContact` — see its note.)
 * Uses every contact that can be read. Rejects when none can and some are saved, so that callers
 * can say no message was prepared instead of behaving as if no contact exists.
 */
export async function getAlertPhoneNumbers(): Promise<string[]> {
  const [first, others] = await Promise.allSettled([loadEmergencyContact(), loadAdditionalContacts()]);
  const primary = first.status === 'fulfilled' ? first.value : null;
  const additional = others.status === 'fulfilled' ? others.value : [];
  const seen = new Set<string>();
  const out: string[] = [];

  const push = (raw: string) => {
    const n = normalizePhoneDigits(raw);
    if (!n || seen.has(n)) return;
    seen.add(n);
    out.push(n);
  };

  if (primary?.phone) push(primary.phone);
  for (const c of additional) {
    if (c?.phone) push(c.phone);
  }
  if (out.length === 0) {
    const failed = [first, others].find((r) => r.status === 'rejected');
    if (failed) throw failed.reason;
  }
  return out;
}

// Trusted-number order above is consumed by `utils/sms` and `sessionService.startSession` for alerts.

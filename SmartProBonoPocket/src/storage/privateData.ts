import AsyncStorage from '@react-native-async-storage/async-storage';
import { Alert, Platform } from 'react-native';
import { personalVault, vaultPort } from '../features/incidents/vault.ts';
import { createPrivateStorage, type KeyValueStorage } from './privateStorage.ts';

export const KEYS = {
  events: '@smartprobono_safety_events',
  contact: '@smartprobono_emergency_contact',
  secondaryContact: '@smartprobono_secondary_contact',
  additionalContacts: '@smartprobono_trusted_additional_v1',
  medicalNotes: '@smartprobono_medical_notes',
  kidSchedule: '@smartprobono_kid_schedule_v1',
  activeSession: '@pocketbuddy_active_live_session',
  recordings: '@smartpocketbuddy_recordings',
} as const;

const sealed = createPrivateStorage(vaultPort, AsyncStorage);
/** Android has no vault yet and keeps its existing app storage. iPhone never falls back to it. */
const unsealed: KeyValueStorage = {
  getItem: key => AsyncStorage.getItem(key),
  setItem: (key, value) => AsyncStorage.setItem(key, value),
  removeItem: key => AsyncStorage.removeItem(key),
  update: async (key, change) => AsyncStorage.setItem(key, change(await AsyncStorage.getItem(key))),
};
export const privateStorage: KeyValueStorage = Platform.OS === 'ios' ? sealed : unsealed;

function isValid(key: string, value: string): boolean {
  if (key === KEYS.medicalNotes) return true;
  try {
    const data: unknown = JSON.parse(value);
    const isList = key === KEYS.events || key === KEYS.additionalContacts || key === KEYS.recordings;
    return isList ? Array.isArray(data) : !!data && typeof data === 'object';
  } catch { return false; }
}

/**
 * Seals older data at launch and tells the user when something cannot be opened. Until they choose to
 * remove it, saving that data fails with a message instead of replacing it.
 */
export async function checkPrivateData(): Promise<void> {
  if (Platform.OS !== 'ios') return;
  try {
    if (await personalVault.status() === 'missing') {
      ask('Add your contacts again', 'Your saved contacts, medical notes and session history cannot be opened on this iPhone. This can happen after restoring a backup from another iPhone. Start fresh, then add your emergency contact.',
        () => sealed.reset(personalVault.destroy));
      return;
    }
    const damaged = await sealed.inspect(Object.values(KEYS), isValid);
    if (damaged.length === 0) return;
    const contacts = damaged.some(key => key === KEYS.contact || key === KEYS.additionalContacts || key === KEYS.secondaryContact);
    ask('Some saved data is damaged', contacts
      ? 'Your emergency contacts cannot be opened. Remove the damaged copy, then add them again.'
      : 'Part of your saved history or settings cannot be opened. Remove the damaged copy so that new data can be saved.',
      async () => { for (const key of damaged) await sealed.removeItem(key); });
  } catch { /* Temporary, such as before the first unlock. Checked again at the next launch. */ }
}
function ask(title: string, detail: string, remove: () => Promise<void>): void {
  Alert.alert(title, detail, [
    { text: 'Not now', style: 'cancel' },
    { text: 'Remove and start fresh', style: 'destructive', onPress: () => void remove().catch(() => Alert.alert('Could not finish', 'Nothing new was saved. Please try again after restarting the app.')) },
  ]);
}

/** Starts a new store after the key is lost. Refuses while a key exists. */
export async function resetPersonalAfterKeyLoss(): Promise<void> {
  await sealed.reset(async () => {
    if (await personalVault.status() !== 'missing') throw new Error('The key is not missing.');
    await personalVault.destroy();
  });
}

export async function erasePrivateData(): Promise<void> {
  if (Platform.OS === 'ios') await sealed.reset(personalVault.destroy);
}

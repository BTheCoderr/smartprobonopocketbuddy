import AsyncStorage from '@react-native-async-storage/async-storage';
import { requireNativeModule } from 'expo-modules-core';
import { Platform } from 'react-native';
import { createIncidentStore, type VaultPort } from './store.ts';

type NativeVault = VaultPort & {
  personalStatus(): ReturnType<VaultPort['status']>;
  personalDestroy(): Promise<void>;
  exportBackup(text: string, password: string, fileName: string): Promise<string>;
  saveBackupExport(uri: string): Promise<boolean>;
  discardBackupExports(): Promise<void>;
  openBackup(uri: string, password: string): Promise<string>;
  authenticate(reason: string): Promise<'success' | 'failed' | 'unavailable'> };
let native: NativeVault | null = null;
if (Platform.OS === 'ios') {
  try { native = requireNativeModule<NativeVault>('PocketVault'); } catch { /* This build does not contain the vault. */ }
}
export const vaultAvailable = native !== null;

/** Rejects when the native vault is absent. Never add another storage path here. */
async function required(): Promise<NativeVault> {
  if (!native) throw Object.assign(new Error('Encrypted storage is unavailable.'), { code: 'VAULT_UNAVAILABLE' });
  return native;
}
export const vaultPort: VaultPort = {
  status: async () => (await required()).status(),
  names: async collection => (await required()).names(collection),
  write: async (collection, name, text) => (await required()).write(collection, name, text),
  read: async (collection, name) => (await required()).read(collection, name),
  readAll: async collection => (await required()).readAll(collection),
  remove: async (collection, name) => (await required()).remove(collection, name),
  destroy: async () => (await required()).destroy(),
};
/** Contacts, history and similar data use a separate key. See src/storage/privateData.ts. */
export const personalVault = {
  status: async () => (await required()).personalStatus(),
  destroy: async () => (await required()).personalDestroy(),
};
/** Password-sealed files. `exportBackup` returns a temporary file that holds no readable text. */
export const backupFiles = {
  exportBackup: async (text: string, password: string, fileName: string) => (await required()).exportBackup(text, password, fileName),
  /** Opens Files. False means the owner closed it without saving. */
  save: async (uri: string) => (await required()).saveBackupExport(uri),
  discard: async () => (await required()).discardBackupExports(),
  open: async (uri: string, password: string) => (await required()).openBackup(uri, password),
};
/** The only incident store. All callers share it so that writes stay in order. */
export const incidentVault = createIncidentStore(vaultPort, AsyncStorage);
// Runs at launch. A failure is shown when the notes screen opens and retries there.
if (native) void incidentVault.prepare().catch(() => undefined);

/** Permanently removes incidents. On a build without the vault, only older plaintext notes can exist. */
export async function eraseIncidents(): Promise<void> {
  if (native) await incidentVault.eraseAll();
}

const LOCK_KEY = '@smartpocketbuddy_vault_lock_v1';
/** Hides saved notes in the app until the owner authenticates. Encryption does not depend on it. */
export async function getVaultLock(): Promise<boolean> {
  try { return (await AsyncStorage.getItem(LOCK_KEY)) === 'on'; }
  catch { return true; }
}
export async function setVaultLock(on: boolean): Promise<void> {
  await AsyncStorage.setItem(LOCK_KEY, on ? 'on' : 'off');
}
export async function authenticate(reason: string): Promise<'success' | 'failed' | 'unavailable'> {
  try { return await (await required()).authenticate(reason); }
  catch { return 'unavailable'; }
}

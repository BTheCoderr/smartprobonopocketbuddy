import { loadAdditionalContacts } from '../../storage/contactStorage';
import { MAX_EVENTS } from '../../storage/eventStorage';
import { KEYS, privateStorage, resetPersonalAfterKeyLoss } from '../../storage/privateData';
import { backupFiles, incidentVault, personalVault, vaultPort } from '../incidents/vault';
import { createBackup, decodeBackup, encodeBackup, type BackupData, type RestoreResult } from './backup';

const backup = createBackup(incidentVault, privateStorage, KEYS, MAX_EVENTS);
/** Moves the older single extra contact into the list. A failure shows up when the list is read. */
const settleContacts = () => loadAdditionalContacts().catch(() => undefined);

export async function makeBackup(password: string): Promise<{ uri: string; missing: string[] }> {
  await settleContacts();
  const { data, missing } = await backup.collect();
  const uri = await backupFiles.exportBackup(encodeBackup(data), password, `SmartProBono-backup-${data.createdAt.slice(0, 10)}.pbbackup`);
  return { uri, missing };
}
export const saveBackupFile = (uri: string) => backupFiles.save(uri);
export const discardBackupFile = () => backupFiles.discard().catch(() => undefined);
export const openBackup = async (uri: string, password: string): Promise<BackupData> => decodeBackup(await backupFiles.open(uri, password));

/** True when saved data is here without its key, as after moving to a new iPhone. It can never be opened. */
export async function hasLostKey(): Promise<boolean> {
  return (await Promise.all([vaultPort.status(), personalVault.status()])).includes('missing');
}
/** Call only after the user agrees to replace data that cannot be opened. */
export async function restoreBackup(data: BackupData): Promise<RestoreResult> {
  if (await vaultPort.status() === 'missing') await incidentVault.resetAfterKeyLoss();
  if (await personalVault.status() === 'missing') await resetPersonalAfterKeyLoss();
  await settleContacts();
  return backup.restore(data);
}

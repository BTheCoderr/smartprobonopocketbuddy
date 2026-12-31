export type VaultProblem = { title: string; detail: string; canReset: boolean };
const code = (error: unknown) => (error as { code?: unknown } | null)?.code;

export function vaultProblem(error: unknown): VaultProblem {
  switch (code(error)) {
    case 'VAULT_UNAVAILABLE':
      return { title: 'Encrypted storage is not available', detail: 'This version of the app cannot encrypt notes, so it will not save them. Update the app and try again.', canReset: false };
    case 'VAULT_LOCKED':
      return { title: 'Notes are still locked', detail: 'Unlock your iPhone once after restarting it, then try again.', canReset: false };
    case 'VAULT_KEY_MISSING':
      return { title: 'These notes cannot be opened', detail: 'The encryption key is not on this iPhone. This can happen after restoring from a backup made on another iPhone. If you still have that iPhone, export your notes from it before you start over here.', canReset: true };
    default:
      return { title: 'Could not open saved notes', detail: 'Nothing was changed or deleted. Try again.', canReset: false };
  }
}
export function saveProblem(error: unknown): string {
  switch (code(error)) {
    case 'VAULT_UNAVAILABLE': case 'VAULT_LOCKED': case 'VAULT_KEY_MISSING': return vaultProblem(error).detail + ' Your draft is still here.';
    case 'VAULT_FULL': return 'You have reached the limit of 200 notes. Export or delete one, then save again. Your draft is still here.';
    default: return 'Your draft is still here. Try again or copy your notes somewhere safe.';
  }
}

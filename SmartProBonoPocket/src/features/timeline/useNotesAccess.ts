import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { authenticate, getVaultLock } from '../incidents/vault';

export type NotesAccess = 'checking' | 'locked' | 'open';
/** Shared by the timeline and record screens, so one unlock covers both until the app leaves the foreground. */
let unlocked = false;
const listeners = new Set<() => void>();
AppState.addEventListener('change', state => {
  if (state === 'background') { unlocked = false; listeners.forEach(listener => listener()); }
});

/** Applies the notes lock. Callers must drop decrypted notes from state when access is not 'open'. */
export function useNotesAccess() {
  const [access, setAccess] = useState<NotesAccess>('checking');
  const refresh = useCallback(() => {
    void getVaultLock().then(on => setAccess(!on || unlocked ? 'open' : 'locked'));
  }, []);
  useEffect(() => {
    // Hide at once, then check whether the lock is on.
    const listener = () => { setAccess('checking'); refresh(); };
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  }, [refresh]);
  useFocusEffect(refresh);
  const unlock = useCallback(async () => {
    const result = await authenticate('View your incident notes');
    if (result === 'success') { unlocked = true; setAccess('open'); }
    return result;
  }, []);
  return { access, unlock };
}

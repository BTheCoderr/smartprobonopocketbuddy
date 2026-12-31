import React, { useEffect, useRef, useState } from 'react';
import { Alert, KeyboardAvoidingView, ScrollView, StyleSheet, Text, TextInput, useColorScheme, View } from 'react-native';
import { File } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Button } from '../components/Button';
import { InlineError } from '../components/InlineError';
import { discardBackupFile, hasLostKey, makeBackup, openBackup, restoreBackup } from '../features/backup';
import { backupProblem, describeBackup, describeResult, passwordProblem, type BackupData } from '../features/backup/backup';
import { authenticate, getVaultLock } from '../features/incidents/vault';
import { colors } from '../theme/colors';

const confirm = (title: string, detail: string, action: string) => new Promise<boolean>(resolve =>
  Alert.alert(title, detail, [{ text: 'Cancel', style: 'cancel', onPress: () => resolve(false) }, { text: action, onPress: () => resolve(true) }]));

export function BackupScreen() {
  const theme = useColorScheme() === 'dark' ? colors.dark : colors.light;
  const [password, setPassword] = useState('');
  const [repeated, setRepeated] = useState('');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [file, setFile] = useState<{ uri: string; name: string } | null>(null);
  const [openWith, setOpenWith] = useState('');
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'save' | 'restore' | null>(null);
  const working = useRef(false);
  useEffect(() => () => { void discardBackupFile(); }, []);

  const run = async (name: 'save' | 'restore', work: () => Promise<void>) => {
    if (working.current) return;
    working.current = true; setBusy(name);
    try { await work(); } finally { working.current = false; setBusy(null); }
  };

  const save = () => run('save', async () => {
    const problem = passwordProblem(password, repeated);
    setSaveError(problem);
    if (problem) return;
    try {
      // Without this check, a backup would be a way around the notes lock.
      if (await getVaultLock()) {
        const access = await authenticate('Back up your incident notes');
        if (access === 'unavailable') setSaveError('Set a passcode in iPhone Settings, then try again.');
        if (access !== 'success') return;
      }
      const { uri, missing } = await makeBackup(password);
      if (missing.length > 0 && !await confirm('Some data is not in this backup', `This could not be opened: ${missing.join(', ')}.`, 'Continue')) return;
      await Sharing.shareAsync(uri, { UTI: 'public.data', dialogTitle: 'Save your backup' });
      setPassword(''); setRepeated('');
      Alert.alert('Check your backup', 'If you saved the file, make sure you can find it. Keep it somewhere other than this iPhone.');
    } catch (error) {
      setSaveError(backupProblem(error, 'The backup could not be made. Your data on this iPhone is unchanged.'));
    } finally { await discardBackupFile(); }
  });

  const choose = () => run('restore', async () => {
    setRestoreError(null);
    try {
      const picked = await File.pickFileAsync();
      const chosen = Array.isArray(picked) ? picked[0] : picked;
      if (chosen) { setFile({ uri: chosen.uri, name: decodeURIComponent(chosen.uri.split('/').pop() ?? 'Backup') }); setOpenWith(''); }
    } catch (error) {
      if (!/cancel/i.test(String((error as Error)?.message))) setRestoreError('The file could not be opened. Please try again.');
    }
  });

  const restore = () => run('restore', async () => {
    if (!file) return;
    setRestoreError(null);
    let data: BackupData;
    try { data = await openBackup(file.uri, openWith); }
    catch (error) { setRestoreError(backupProblem(error, 'The backup could not be opened. Nothing was changed.')); return; }
    try {
      const replaces = await hasLostKey();
      const detail = `From ${new Date(data.createdAt).toLocaleDateString()}. ${describeBackup(data)}\n\n` + (replaces
        ? 'Saved data on this iPhone that can no longer be opened will be removed and replaced.'
        : 'This adds what is missing. Contacts already on this iPhone are kept.');
      if (!await confirm('Restore this backup?', detail, 'Restore')) return;
      const result = await restoreBackup(data);
      setFile(null); setOpenWith('');
      Alert.alert('Backup restored', describeResult(result));
    } catch (error) {
      setRestoreError(backupProblem(error, 'The restore did not finish. Some items may already be restored. It is safe to try again.'));
    }
  });

  const input = [styles.input, { color: theme.text, backgroundColor: theme.surface, borderColor: theme.border }];
  const field = { secureTextEntry: true, autoCapitalize: 'none', autoCorrect: false, editable: busy === null, placeholderTextColor: theme.textMuted } as const;
  return (
    <KeyboardAvoidingView style={styles.flex} behavior="padding" keyboardVerticalOffset={100}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        <View style={styles.section}>
          <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>Save a backup</Text>
          <Text style={[styles.body, { color: theme.text }]}>
            Makes one encrypted file with your incident notes, contacts, medical notes, kid schedule and session history. You choose where to keep it.
          </Text>
          <Text style={[styles.body, { color: theme.text }]}>
            Recordings are not included. Share any recording you want to keep separately.
          </Text>
          <Text style={[styles.strong, { color: theme.text }]}>
            If you forget this password, nobody can open the backup, including us.
          </Text>
          <TextInput {...field} style={input} value={password} onChangeText={setPassword} placeholder="Backup password" accessibilityLabel="Backup password" textContentType="newPassword" />
          <TextInput {...field} style={input} value={repeated} onChangeText={setRepeated} placeholder="Repeat password" accessibilityLabel="Repeat password" textContentType="newPassword" />
          {saveError && <InlineError message={saveError} />}
          <Button title="Save a backup" onPress={() => void save()} loading={busy === 'save'} disabled={busy !== null} />
        </View>
        <View style={styles.section}>
          <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>Restore a backup</Text>
          <Text style={[styles.body, { color: theme.text }]}>Adds what is missing and any newer versions of your notes. Nothing else on this iPhone changes.</Text>
          {file && <>
            <Text style={[styles.body, { color: theme.textMuted }]}>{file.name}</Text>
            <TextInput {...field} style={input} value={openWith} onChangeText={setOpenWith} placeholder="Password for this backup" accessibilityLabel="Password for this backup" textContentType="password" />
          </>}
          {restoreError && <InlineError message={restoreError} />}
          {file && <Button title="Open backup" onPress={() => void restore()} loading={busy === 'restore'} disabled={busy !== null || !openWith} />}
          <Button title={file ? 'Choose another file' : 'Choose a backup file'} variant="secondary" onPress={() => void choose()} disabled={busy !== null} />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { padding: 24, paddingBottom: 48, gap: 40 },
  section: { gap: 12 },
  title: { fontSize: 20, fontWeight: '700' },
  body: { fontSize: 16, lineHeight: 23 },
  strong: { fontSize: 16, lineHeight: 23, fontWeight: '600' },
  input: { minHeight: 50, borderWidth: 1, borderRadius: 12, paddingHorizontal: 16, fontSize: 16 },
});

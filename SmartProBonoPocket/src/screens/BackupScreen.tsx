import React, { useEffect, useRef, useState } from 'react';
import { Alert, KeyboardAvoidingView, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useHeaderHeight } from '@react-navigation/elements';
import { File } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Button } from '../components/Button';
import { InlineError } from '../components/InlineError';
import { discardBackupFile, hasLostKey, makeBackup, openBackup, restoreBackup } from '../features/backup';
import { backupProblem, describeBackup, describeResult, passwordProblem, type BackupData } from '../features/backup/backup';
import { authenticate, getVaultLock } from '../features/incidents/vault';
import { Row, Section } from '../ui/List';
import { useTheme } from '../ui/theme';

const confirm = (title: string, detail: string, action: string) => new Promise<boolean>(resolve =>
  Alert.alert(title, detail, [{ text: 'Cancel', style: 'cancel', onPress: () => resolve(false) }, { text: action, onPress: () => resolve(true) }]));

export function BackupScreen() {
  const theme = useTheme();
  const headerHeight = useHeaderHeight();
  const [password, setPassword] = useState('');
  const [repeated, setRepeated] = useState('');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [file, setFile] = useState<{ uri: string; name: string } | null>(null);
  const [openWith, setOpenWith] = useState('');
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'save' | 'restore' | null>(null);
  const working = useRef(false);
  const scroll = useRef<ScrollView>(null);
  const passwordsTop = useRef(0);
  /** Once the keyboard is up, moves the fields to the top so the button below them is not covered. */
  const reveal = (kind: 'newPassword' | 'password') => setTimeout(() => {
    if (kind === 'password') scroll.current?.scrollToEnd({ animated: true });
    else scroll.current?.scrollTo({ y: passwordsTop.current, animated: true });
  }, 350);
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

  const text = [styles.body, { color: theme.text }];
  const passwordField = (label: string, value: string, onChange: (value: string) => void, kind: 'newPassword' | 'password') => (
    <TextInput style={[styles.input, { color: theme.text }]} value={value} onChangeText={onChange} placeholder={label} accessibilityLabel={label} textContentType={kind} onFocus={() => reveal(kind)}
      placeholderTextColor={theme.textMuted} secureTextEntry autoCapitalize="none" autoCorrect={false} editable={busy === null} />
  );
  return (
    <KeyboardAvoidingView style={[styles.flex, { backgroundColor: theme.background }]} behavior="padding" keyboardVerticalOffset={headerHeight}>
      <ScrollView ref={scroll} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        <View style={styles.block}>
          <Section title="Save a backup" footer="If you forget this password, nobody can open the backup, including us.">
            <View style={styles.about} onLayout={event => { passwordsTop.current = event.nativeEvent.layout.height; }}>
              <Text style={text}>Makes one encrypted file with your incident notes, contacts, medical notes, kid schedule and session history. You choose where to keep it.</Text>
              <Text style={text}>Recordings are not included. Share any recording you want to keep separately.</Text>
            </View>
            {passwordField('Backup password', password, setPassword, 'newPassword')}
            {passwordField('Repeat password', repeated, setRepeated, 'newPassword')}
          </Section>
          {saveError && <InlineError message={saveError} />}
          <Button title="Save a backup" onPress={() => void save()} loading={busy === 'save'} disabled={busy !== null} />
        </View>
        <View style={styles.block}>
          <Section title="Restore a backup">
            <View style={styles.about}>
              <Text style={text}>Adds what is missing and any newer versions of your notes. Nothing else on this iPhone changes.</Text>
            </View>
            {file && <Row symbol="doc" title={file.name} />}
            {file && passwordField('Password for this backup', openWith, setOpenWith, 'password')}
          </Section>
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
  content: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 48, gap: 36 },
  block: { gap: 14 },
  about: { padding: 16, gap: 10 },
  body: { fontSize: 16, lineHeight: 22 },
  input: { minHeight: 52, paddingHorizontal: 16, paddingVertical: 14, fontSize: 17 },
});

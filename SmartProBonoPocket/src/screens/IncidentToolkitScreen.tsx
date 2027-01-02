import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, AppState, KeyboardAvoidingView, Platform, Pressable, ScrollView, Share, StyleSheet, Switch, Text, TextInput, useColorScheme, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { usePreventRemove } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/types';
import { colors } from '../theme/colors';
import { blankDraft, INCIDENT_TYPES, LIMITS, reportText, type Draft, type Incident, type IncidentType } from '../features/incidents/model';
import { authenticate, getVaultLock, incidentVault as store, setVaultLock } from '../features/incidents/vault';
import { saveProblem, vaultProblem, type VaultProblem } from '../features/incidents/messages';

import { ReviewPanel } from '../features/intelligence/ReviewPanel';
import { incidentPreparation } from '../features/intelligence/review';

type Access = 'checking' | 'locked' | 'open';
const kinds = Object.keys(INCIDENT_TYPES) as IncidentType[];
type Editor = { draft: Draft; original: Incident | null; practice: boolean };
const FIELDS = [
  { key: 'when', label: 'When did it happen?', hint: 'Approximate time is fine.' },
  { key: 'where', label: 'Where did it happen?', hint: 'Use only details you need.' },
  { key: 'account', label: 'What happened?', hint: 'Describe what you personally observed. Note uncertainty.', multiline: true },
  { key: 'followUp', label: 'Follow-up or items to collect', hint: 'Optional. Include only what you choose.', multiline: true },
] as const;

export function IncidentToolkitScreen({ navigation }: NativeStackScreenProps<RootStackParamList, 'IncidentToolkit'>) {
  const theme = useColorScheme() === 'dark' ? colors.dark : colors.light;
  const [records, setRecords] = useState<Incident[]>([]);
  const [loading, setLoading] = useState(true);
  const [problem, setProblem] = useState<VaultProblem | null>(null);
  const [damaged, setDamaged] = useState<string[]>([]);
  const [unreadable, setUnreadable] = useState(0);
  const [recovered, setRecovered] = useState(0);
  const [legacyUnreadable, setLegacyUnreadable] = useState(false);
  const [lockOn, setLockOn] = useState(false);
  const lockOnRef = useRef(false);
  const [access, setAccess] = useState<Access>('checking');
  const accessRef = useRef<Access>('checking');
  const mounted = useRef(true);
  const failed = problem !== null;
  const [editor, setEditor] = useState<Editor | null>(null);
  const [practice, setPractice] = useState(false);
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const dirty = !!editor && !editor.practice && FIELDS.some(({key}) => editor.draft[key] !== (editor.original?.[key] ?? ''));
  const openRecord = (record: Incident) => {
    const { type, when, where, account, followUp } = record;
    setEditor({ draft: { type, when, where, account, followUp }, original: record, practice: false });
    setPreview(false);
  };
  const changeAccess = (next: Access) => { accessRef.current = next; setAccess(next); };
  const load = async () => {
    setLoading(true);
    try {
      const contents = await store.list();
      if (!mounted.current || accessRef.current !== 'open') return;
      setRecords(contents.records); setDamaged(contents.damaged); setUnreadable(contents.unreadable); setLegacyUnreadable(contents.legacyUnreadable);
      if (contents.recovered) setRecovered(contents.recovered);
      setProblem(null);
    } catch (error) { if (mounted.current) setProblem(vaultProblem(error)); }
    finally { if (mounted.current) setLoading(false); }
  };
  useEffect(() => {
    mounted.current = true;
    void getVaultLock().then(on => {
      if (!mounted.current) return;
      lockOnRef.current = on; setLockOn(on); changeAccess(on ? 'locked' : 'open');
      if (on) setLoading(false); else void load();
    });
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'background' && lockOnRef.current) { changeAccess('locked'); setRecords([]); setDamaged([]); }
    });
    return () => { mounted.current = false; subscription.remove(); };
  }, []);
  const unlock = async () => {
    const result = await authenticate('View your incident notes');
    if (!mounted.current) return;
    if (result === 'success') { changeAccess('open'); await load(); }
    else if (result === 'unavailable') Alert.alert('Could not unlock', 'Set a passcode in iPhone Settings, then try again. Your notes are still saved.');
  };
  const toggleLock = async (on: boolean) => {
    const result = await authenticate(on ? 'Turn on the notes lock' : 'Turn off the notes lock');
    if (result === 'unavailable') { Alert.alert('Lock not available', 'Set a passcode in iPhone Settings first.'); return; }
    if (result !== 'success') return;
    try { await setVaultLock(on); lockOnRef.current = on; setLockOn(on); }
    catch { Alert.alert('Could not change the lock', 'Please try again.'); }
  };
  /** Runs one destructive or sharing action at a time. */
  const exclusive = async (work: () => Promise<void>, title: string, detail: string) => {
    if (busyRef.current) return;
    busyRef.current = true; setBusy(true);
    try { await work(); } catch { Alert.alert(title, detail); }
    finally { busyRef.current = false; setBusy(false); }
  };
  const confirm = (title: string, detail: string, button: string, work: () => Promise<void>) => Alert.alert(title, detail, [
    { text: 'Cancel', style: 'cancel' },
    { text: button, style: 'destructive', onPress: () => void exclusive(work, 'Could not finish', 'Deletion is not confirmed. Please try again.') },
  ]);
  const exportAll = () => Alert.alert('Export all notes?', 'The export is plain text and is not encrypted. The app you choose may keep a copy.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Export', onPress: () => void exclusive(async () => { await Share.share({ message: records.map(reportText).join('\n\n----------\n\n') }); }, 'Could not open sharing', 'Your notes are still saved.') },
  ]);
  const deleteDamaged = () => confirm('Delete damaged notes?', 'The saved copies are damaged or were encrypted with a different key, so the app cannot open them. This cannot be undone.', 'Delete',
    async () => { for (const id of damaged) await store.remove(id); await load(); });
  const eraseAll = () => confirm('Erase all incident notes?', 'This deletes every saved note and its encryption key from this iPhone. Recordings, history, backups and copies you shared are not removed. This cannot be undone.', 'Erase all',
    async () => { await store.eraseAll(); setRecovered(0); await load(); });
  const startOver = () => confirm('Start over without these notes?', 'This permanently deletes the notes that cannot be opened and creates a new key.', 'Delete and start over',
    async () => { await store.resetAfterKeyLoss(); await load(); });
  usePreventRemove(dirty || busy, ({ data }) => {
    if (busyRef.current) return;
    Alert.alert('Discard unsaved changes?', 'Saved records are not affected.', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: () => navigation.dispatch(data.action) },
    ]);
  });
  const leaveEditor = () => {
    if (busyRef.current) return;
    const close = () => { setEditor(null); setPreview(false); };
    if (dirty) Alert.alert('Discard unsaved changes?', 'Saved records are not affected.', [
      { text: 'Keep editing', style: 'cancel' }, { text: 'Discard', style: 'destructive', onPress: close },
    ]);
    else close();
  };
  const save = async () => {
    if (!editor || editor.practice || busyRef.current || failed) return;
    if (!editor.draft.account.trim()) { Alert.alert('Add your account', 'Write a short description first.'); return; }
    busyRef.current = true; setBusy(true);
    try {
      const record = await store.save(editor.draft, editor.original?.id);
      setRecords(previous => [record, ...previous.filter(r => r.id !== record.id)]);
      if (accessRef.current === 'open') { openRecord(record); setPreview(true); }
      else { setEditor(null); setRecords([]); Alert.alert('Note saved', 'It is encrypted on this iPhone. Unlock your notes to view it.'); }
    } catch (error) { Alert.alert('Could not save', saveProblem(error)); }
    finally { busyRef.current = false; setBusy(false); }
  };
  const remove = (record: Incident) => {
    if (busyRef.current) return;
    Alert.alert('Delete this record?', 'This deletes the local note. Copies you previously shared are not removed.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: async () => {
        if (busyRef.current) return;
        busyRef.current = true; setBusy(true);
        try { await store.remove(record.id); setRecords(old => old.filter(r => r.id !== record.id)); setEditor(null); setPreview(false); }
        catch { Alert.alert('Could not delete', 'Please try again. Your record has not been confirmed deleted.'); }
        finally { busyRef.current = false; setBusy(false); }
      } },
    ]);
  };
  const share = async (record: Incident) => {
    if (busyRef.current || dirty) return;
    busyRef.current = true; setBusy(true);
    try { await Share.share({ message: reportText(record) }); }
    catch { Alert.alert('Could not open sharing', 'Your record is still saved.'); }
    finally { busyRef.current = false; setBusy(false); }
  };
  const action = (title: string, onPress: () => void, primary = false, disabled = false) => (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
      style={({ pressed }) => [styles.button, { backgroundColor: primary ? '#0F4350' : theme.surface, borderColor: primary ? '#0F4350' : theme.border, opacity: disabled ? 0.5 : pressed ? 0.76 : 1 }]}>
      <Text style={[styles.buttonText, { color: primary ? '#FFFFFF' : theme.text }]}>{title}</Text>
    </Pressable>
  );
  const covered = access !== 'open' && !!editor?.original;
  const lockCard = (
    <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      <View style={styles.line}>
        <Ionicons name="lock-closed" size={20} color={theme.primaryAccent}/>
        <Text style={[styles.kindTitle, { color: theme.text }]}>Saved notes are locked</Text>
      </View>
      {action('Unlock', () => void unlock(), true, access === 'checking')}
    </View>
  );
  const card = { backgroundColor: theme.surface, borderColor: theme.border };
  return (
    <KeyboardAvoidingView style={[styles.flex, { backgroundColor: theme.background }]} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      {/* A new key starts each view at the top instead of keeping the last scroll position. */}
      <ScrollView key={!editor ? 'list' : preview ? 'report' : 'edit'} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive">
        {covered ? lockCard : editor ? <>
          {action('Back to toolkit', leaveEditor, false, busy)}
          <Text accessibilityRole="header" style={[styles.heading, { color: theme.text }]}>{INCIDENT_TYPES[editor.draft.type].title}</Text>
          {editor.practice ? <Text style={[styles.body, { color: theme.textMuted }]}>Practice only. Use fictional details; nothing is saved or shared.</Text>
            : <Text style={[styles.body, { color: theme.textMuted }]}>Only document when safe. These are your notes, not verified evidence or legal advice.</Text>}
          {preview && editor.original && !dirty ? <>
            <View style={[styles.card, card]}>
              <Text accessibilityRole="header" style={[styles.section, { color: theme.text }]}>Encrypted on this iPhone</Text>
              <Text selectable style={[styles.body, { color: theme.text }]}>{reportText(editor.original)}</Text>
            </View>
            <View style={[styles.card, card]}>
              <Text accessibilityRole="header" style={[styles.section, { color: theme.text }]}>Preparation checklist</Text>
              {incidentPreparation(editor.original).map(item => <View key={item.label} style={styles.line}>
                <Ionicons name={item.entered ? 'checkmark-circle-outline' : 'ellipse-outline'} size={20} color={theme.primaryAccent}/>
                <View style={styles.grow}>
                  <Text style={[styles.kindTitle, { color: theme.text }]}>{item.label} • {item.entered ? 'Entered' : 'Not entered'}</Text>
                  {!item.entered && <Text style={[styles.caption, { color: theme.textMuted }]}>{item.prompt}</Text>}
                </View>
              </View>)}
              <Text style={[styles.caption, { color: theme.textMuted }]}>This checks only which fields have text, not the accuracy or legal sufficiency of your notes.</Text>
            </View>
            <ReviewPanel source={[editor.original.when, editor.original.where, editor.original.account, editor.original.followUp].filter(Boolean).join('\n')} task="incident"/>
            <Text style={[styles.body, { color: theme.textMuted }]}>Review personal details before sharing. Other apps may keep a copy.</Text>
            {action('Share report text', () => void share(editor.original!), true, busy)}
            {action('Edit notes', () => setPreview(false), false, busy)}
            {action('Delete record', () => remove(editor.original!), false, busy)}
          </> : <>
            <View style={[styles.card, card]}>
              <Text accessibilityRole="header" style={[styles.section, { color: theme.text }]}>What to collect</Text>
              {INCIDENT_TYPES[editor.draft.type].prompts.map(prompt => <View key={prompt} style={styles.line}>
                <Ionicons name="checkmark-circle-outline" size={20} color={theme.primaryAccent}/>
                <Text style={[styles.body, styles.grow, { color: theme.text }]}>{prompt}</Text>
              </View>)}
            </View>
            {FIELDS.map(field => <View key={field.key} style={styles.field}>
              <Text style={[styles.section, { color: theme.text }]}>{field.label}</Text>
              <TextInput accessibilityLabel={field.label} editable={!busy} value={editor.draft[field.key]} placeholder={field.hint}
                placeholderTextColor={theme.textMuted} maxLength={LIMITS[field.key]} multiline={'multiline' in field} textAlignVertical={'multiline' in field ? 'top' : 'center'}
                style={[styles.input, card, { color: theme.text, minHeight: 'multiline' in field ? 116 : 52 }]}
                onChangeText={value => setEditor(old => old ? { ...old, draft: { ...old.draft, [field.key]: value } } : old)}/>
            </View>)}
            {editor.practice ? action('Finish practice', () => { setEditor(null); setPractice(false); Alert.alert('Practice complete', 'No practice details were saved.'); }, true)
              : <>
                <Text style={[styles.body, { color: theme.textMuted }]}>Notes are encrypted on this iPhone. If you lose this iPhone or its encryption key, SmartProBono cannot recover them, so export anything you must keep.</Text>
                {action(busy ? 'Saving…' : 'Save and review report', () => void save(), true, busy || !editor.draft.account.trim() || failed)}
              </>}
            {editor.original && !dirty ? action('Review saved report', () => setPreview(true), false, busy) : null}
          </>}
        </> : <>
          <Text accessibilityRole="header" style={[styles.heading, { color: theme.text }]}>Document what matters.</Text>
          <Text style={[styles.body, { color: theme.textMuted }]}>Guided notes and reports, even offline. This app does not dispatch emergency services.</Text>
          <View style={[styles.card, card]}>
            <Text accessibilityRole="header" style={[styles.section, { color: theme.text }]}>Choose a situation</Text>
            <View style={styles.line}>
              {action(practice ? 'Practice mode on' : 'Try practice mode', () => setPractice(!practice), practice)}
            </View>
            {practice && <Text style={[styles.body, { color: theme.textMuted }]}>Fictional session. Nothing saved.</Text>}
            {kinds.map(type => <Pressable key={type} accessibilityRole="button" disabled={!practice && (failed || loading)} accessibilityState={{ disabled: !practice && (failed || loading) }}
              onPress={() => { setEditor({ draft: blankDraft(type), original: null, practice }); setPreview(false); }}
              style={({pressed}) => [styles.kind, { borderTopColor: theme.border, opacity: !practice && (failed || loading) ? 0.5 : pressed ? 0.7 : 1 }]}>
              <Text style={[styles.kindTitle, { color: theme.text }]}>{INCIDENT_TYPES[type].title}</Text>
              <Ionicons name="chevron-forward" size={20} color={theme.textMuted}/>
            </Pressable>)}
          </View>
          <Text accessibilityRole="header" style={[styles.section, { color: theme.text }]}>Saved incident notes</Text>
          {recovered > 0 && access === 'open' && <Text style={[styles.body, { color: theme.textMuted }]}>{recovered === 1 ? 'One damaged note was' : recovered + ' damaged notes were'} restored from a second copy. Check that recent edits are there.</Text>}
          {legacyUnreadable && access === 'open' && <Text style={[styles.body, { color: theme.textMuted }]}>Some older notes could not be read or encrypted. They were left unchanged on this iPhone.</Text>}
          {unreadable > 0 && access === 'open' && <View style={[styles.card, card]}>
            <Text style={[styles.body, { color: theme.text }]}>{unreadable === 1 ? 'One note' : unreadable + ' notes'} could not be read right now. Nothing was deleted.</Text>
            {action('Try again', () => void load(), false, busy)}
          </View>}
          {damaged.length > 0 && <View style={[styles.card, card]}>
            <Text style={[styles.kindTitle, { color: theme.text }]}>{damaged.length === 1 ? 'One note is' : damaged.length + ' notes are'} damaged</Text>
            <Text style={[styles.body, { color: theme.textMuted }]}>The app cannot open {damaged.length === 1 ? 'it' : 'them'}. Your other notes are not affected.</Text>
            {action('Delete damaged notes', deleteDamaged, false, busy)}
          </View>}
          {access !== 'open' ? lockCard : loading ? <ActivityIndicator color={theme.primaryAccent}/> : problem ? <View style={[styles.card, card]}>
            <Text style={[styles.kindTitle, { color: theme.text }]}>{problem.title}</Text>
            <Text style={[styles.body, { color: theme.textMuted }]}>{problem.detail}</Text>
            {action('Try again', () => void load(), true, busy)}
            {problem.canReset && action('Start over without these notes', startOver, false, busy)}
          </View> : records.length === 0 ? <Text style={[styles.body, { color: theme.textMuted }]}>No saved incident notes yet.</Text> : records.map(record => (
            <Pressable key={record.id} accessibilityRole="button" disabled={busy} onPress={() => { openRecord(record); setPreview(true); }}
              style={({ pressed }) => [styles.card, styles.line, card, { opacity: pressed ? 0.75 : 1 }]}>
              <View style={styles.grow}>
                <Text style={[styles.kindTitle, { color: theme.text }]}>{INCIDENT_TYPES[record.type].title}</Text>
                <Text style={[styles.caption, { color: theme.textMuted }]}>Saved {new Date(record.updatedAt).toLocaleString()}</Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color={theme.textMuted}/>
            </Pressable>
          ))}
          {access === 'open' && !loading && !failed && <>
            <View style={[styles.card, styles.line, card]}>
              <View style={styles.grow}>
                <Text style={[styles.kindTitle, { color: theme.text }]}>Lock saved notes</Text>
                <Text style={[styles.caption, { color: theme.textMuted }]}>Ask for Face ID, Touch ID or your passcode to view them. You can still write new notes.</Text>
              </View>
              <Switch accessibilityLabel="Lock saved notes" value={lockOn} onValueChange={value => void toggleLock(value)} trackColor={{ true: theme.primaryAccent }}/>
            </View>
            {records.length > 0 && action('Export all notes', exportAll, false, busy)}
            {(records.length > 0 || damaged.length > 0 || legacyUnreadable) && action('Erase all incident notes', eraseAll, false, busy)}
          </>}
        </>}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { padding: 20, paddingBottom: 48, gap: 16 },
  heading: { fontSize: 31, fontWeight: '800', letterSpacing: -0.8 },
  section: { fontSize: 17, fontWeight: '700' },
  body: { fontSize: 16, lineHeight: 23 },
  caption: { fontSize: 13, lineHeight: 19, marginTop: 4 },
  card: { borderWidth: 1, borderRadius: 20, padding: 16, gap: 12 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  grow: { flex: 1 },
  kind: { borderTopWidth: StyleSheet.hairlineWidth, minHeight: 52, paddingVertical: 12, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  kindTitle: { fontSize: 17, fontWeight: '600', flexShrink: 1 },
  button: { minHeight: 48, paddingVertical: 12, paddingHorizontal: 16, borderWidth: 1, borderRadius: 14, justifyContent: 'center', alignItems: 'center' },
  buttonText: { fontSize: 16, fontWeight: '700', textAlign: 'center' },
  field: { gap: 8 },
  input: { borderRadius: 14, borderWidth: 1, padding: 14, fontSize: 16 },
});

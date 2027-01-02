import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, AppState, KeyboardAvoidingView, Platform, ScrollView, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { useHeaderHeight } from '@react-navigation/elements';
import { usePreventRemove } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/types';
import { Button } from '../components/Button';
import { confirmExport } from '../features/timeline/confirmExport';
import { buildTimeline, fullDate } from '../features/timeline/model';
import { Row, Section, SwitchRow } from '../ui/List';
import { Symbol } from '../ui/Symbol';
import { useTheme } from '../ui/theme';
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
  const theme = useTheme();
  const headerHeight = useHeaderHeight();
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
  const exportPdf = (record: Incident) => void exclusive(() => confirmExport(buildTimeline([record], []), () => navigation.navigate('Plus')), 'Could not make the PDF', 'Your record is still saved.');
  const covered = access !== 'open' && !!editor?.original;
  const muted = [styles.body, { color: theme.textMuted }];
  const lockCard = (
    <Section title="Saved notes are locked" footer="You can still write a new note without unlocking.">
      <Row symbol="lock.fill" title="Unlock" chevron={false} disabled={access === 'checking'} onPress={() => void unlock()}/>
    </Section>
  );
  /** Something is wrong with saved notes. The title and detail are read before the actions. */
  const notice = (title: string, detail: string, actions?: React.ReactNode) => (
    <Section>
      <View accessible accessibilityLabel={title + '. ' + detail} style={styles.notice}>
        <Symbol name="exclamationmark.triangle" color={theme.error}/>
        <View style={styles.grow}>
          <Text style={[styles.label, { color: theme.text }]}>{title}</Text>
          <Text style={muted}>{detail}</Text>
        </View>
      </View>
      {actions}
    </Section>
  );
  const written = (label: string, value: string) => (
    <View style={styles.written} accessible>
      <Text style={[styles.caption, { color: theme.textMuted }]}>{label}</Text>
      <Text selectable style={[styles.body, { color: value ? theme.text : theme.textMuted }]}>{value || 'Not entered'}</Text>
    </View>
  );
  const editing = !!editor && !covered && !(preview && editor.original && !dirty);
  const record = editor?.original;
  const pickerOff = !practice && (failed || loading);
  return (
    <KeyboardAvoidingView style={[styles.flex, { backgroundColor: theme.background }]} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={headerHeight}>
      {/* A new key starts each view at the top instead of keeping the last scroll position. */}
      <ScrollView key={!editor ? 'list' : preview ? 'report' : 'edit'} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive">
        {covered ? lockCard : editor ? <>
          <Button title="Back to toolkit" variant="secondary" onPress={leaveEditor} disabled={busy}/>
          <View style={styles.intro}>
            <Text accessibilityRole="header" maxFontSizeMultiplier={1.4} style={[styles.heading, { color: theme.text }]}>{INCIDENT_TYPES[editor.draft.type].title}</Text>
            <Text style={muted}>{editor.practice ? 'Practice only. Use fictional details; nothing is saved or shared.'
              : 'Only document when safe. These are your notes, not verified evidence or legal advice.'}</Text>
          </View>
          {!editing && record ? <>
            <Section title="Encrypted on this iPhone" footer="Shown exactly as you saved it.">
              {written('What happened', record.account)}
              {written('When', record.when)}
              {written('Where', record.where)}
              {written('Follow-up', record.followUp)}
            </Section>
            <Section title="Saved by this device" footer="From the device clock. It does not prove when an event happened.">
              <Row title="Created" value={fullDate(record.createdAt)}/>
              <Row title="Last edited" value={record.updatedAt === record.createdAt ? 'Not edited' : fullDate(record.updatedAt)}/>
              {record.origin === 'watch' && <Row title="Captured on" value="Apple Watch"/>}
            </Section>
            <Section footer="Review personal details before sharing. Other apps may keep a copy.">
              <Row symbol="square.and.pencil" title="Edit notes" chevron={false} disabled={busy} onPress={() => setPreview(false)}/>
              <Row symbol="doc.richtext" title="Export as PDF" chevron={false} disabled={busy} onPress={() => exportPdf(record)}/>
              <Row symbol="square.and.arrow.up" title="Share report text" chevron={false} disabled={busy} onPress={() => void share(record)}/>
              <Row symbol="trash" title="Delete record" destructive disabled={busy} onPress={() => remove(record)}/>
            </Section>
            <Section title="Preparation checklist" footer="This checks only which fields have text, not the accuracy or legal sufficiency of your notes.">
              {incidentPreparation(record).map(item => <Row key={item.label} symbol={item.entered ? 'checkmark.circle.fill' : 'circle'} title={item.label}
                value={item.entered ? 'Entered' : 'Not entered'} subtitle={item.entered ? undefined : item.prompt}/>)}
            </Section>
            <ReviewPanel source={[record.when, record.where, record.account, record.followUp].filter(Boolean).join('\n')} task="incident"/>
          </> : <>
            <Section title="What to collect">
              {INCIDENT_TYPES[editor.draft.type].prompts.map(prompt => <Row key={prompt} title={prompt}/>)}
            </Section>
            {FIELDS.map(field => <View key={field.key} style={styles.field}>
              <Text style={[styles.label, styles.inset, { color: theme.text }]}>{field.label}</Text>
              <TextInput accessibilityLabel={field.label} editable={!busy} value={editor.draft[field.key]} placeholder={field.hint}
                placeholderTextColor={theme.textMuted} maxLength={LIMITS[field.key]} multiline={'multiline' in field} textAlignVertical={'multiline' in field ? 'top' : 'center'}
                style={[styles.input, { backgroundColor: theme.surface, color: theme.text, minHeight: 'multiline' in field ? 132 : 52 }]}
                onChangeText={value => setEditor(old => old ? { ...old, draft: { ...old.draft, [field.key]: value } } : old)}/>
            </View>)}
            {!editor.practice && <Text style={[styles.caption, styles.inset, { color: theme.textMuted }]}>Notes are encrypted on this iPhone. If you lose this iPhone or its encryption key, SmartProBono cannot recover them, so export anything you must keep.</Text>}
            {record && !dirty ? <Button title="Review saved report" variant="ghost" onPress={() => setPreview(true)} disabled={busy}/> : null}
          </>}
        </> : <>
          <View style={styles.intro}>
            <Text accessibilityRole="header" maxFontSizeMultiplier={1.4} style={[styles.heading, { color: theme.text }]}>Document what matters.</Text>
            <Text style={muted}>Guided notes and reports, even offline. This app does not dispatch emergency services.</Text>
          </View>
          <Section title="New note" footer={practice ? 'Fictional session. Nothing is saved.' : undefined}>
            {kinds.map(type => <Row key={type} title={INCIDENT_TYPES[type].title} disabled={pickerOff}
              onPress={() => { setEditor({ draft: blankDraft(type), original: null, practice }); setPreview(false); }}/>)}
            <SwitchRow title="Practice mode" subtitle="Try it with made-up details." value={practice} onChange={setPractice}/>
          </Section>
          {recovered > 0 && access === 'open' && <Text style={muted}>{recovered === 1 ? 'One damaged note was' : recovered + ' damaged notes were'} restored from a second copy. Check that recent edits are there.</Text>}
          {legacyUnreadable && access === 'open' && notice('Some older notes were not moved', 'They could not be read or encrypted. They were left unchanged on this iPhone.')}
          {unreadable > 0 && access === 'open' && notice((unreadable === 1 ? 'One note' : unreadable + ' notes') + ' could not be read right now', 'Nothing was deleted.',
            <Row title="Try again" chevron={false} disabled={busy} onPress={() => void load()}/>)}
          {damaged.length > 0 && notice((damaged.length === 1 ? 'One note is' : damaged.length + ' notes are') + ' damaged', `The app cannot open ${damaged.length === 1 ? 'it' : 'them'}. Your other notes are not affected.`,
            <Row title="Delete damaged notes" destructive disabled={busy} onPress={deleteDamaged}/>)}
          {access !== 'open' ? lockCard : loading ? <ActivityIndicator color={theme.primaryAccent}/> : problem ? notice(problem.title, problem.detail, [
            <Row key="retry" title="Try again" chevron={false} disabled={busy} onPress={() => void load()}/>,
            problem.canReset && <Row key="reset" title="Start over without these notes" destructive disabled={busy} onPress={startOver}/>,
          ]) : <Section title="Saved incident notes">
            {records.length === 0 ? <Row title="No saved incident notes yet."/> : records.map(item => <Row key={item.id} symbol="lock.fill" title={INCIDENT_TYPES[item.type].title}
              subtitle={'Saved ' + fullDate(item.updatedAt)} disabled={busy} onPress={() => { openRecord(item); setPreview(true); }}/>)}
          </Section>}
          {access === 'open' && !loading && !failed && <Section>
            <SwitchRow title="Lock saved notes" subtitle="Ask for Face ID, Touch ID or your passcode to view them. You can still write new notes." value={lockOn} onChange={value => void toggleLock(value)}/>
            {records.length > 0 && <Row symbol="square.and.arrow.up" title="Export all notes" chevron={false} disabled={busy} onPress={exportAll}/>}
            {(records.length > 0 || damaged.length > 0 || legacyUnreadable) && <Row symbol="trash" title="Erase all incident notes" destructive disabled={busy} onPress={eraseAll}/>}
          </Section>}
        </>}
      </ScrollView>
      {/* Outside the scrolling area, so the keyboard never covers it. */}
      {editing && <View style={[styles.bar, { backgroundColor: theme.background, borderTopColor: theme.border }]}>
        {editor.practice ? <Button title="Finish practice" onPress={() => { setEditor(null); setPractice(false); Alert.alert('Practice complete', 'No practice details were saved.'); }}/>
          : <Button title={busy ? 'Saving…' : 'Save and review report'} onPress={() => void save()} disabled={busy || !editor.draft.account.trim() || failed}/>}
      </View>}
    </KeyboardAvoidingView>
  );
}
const styles = StyleSheet.create({
  flex: { flex: 1 },
  grow: { flex: 1, gap: 4 },
  content: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 48, gap: 24 },
  intro: { gap: 6, paddingHorizontal: 4 },
  heading: { fontSize: 28, fontWeight: '700', letterSpacing: -0.5 },
  body: { fontSize: 17, lineHeight: 24 },
  caption: { fontSize: 13, lineHeight: 18 },
  label: { fontSize: 17, fontWeight: '600' },
  inset: { paddingHorizontal: 4 },
  notice: { flexDirection: 'row', gap: 12, padding: 16 },
  written: { paddingHorizontal: 16, paddingVertical: 12, gap: 3 },
  field: { gap: 8 },
  input: { borderRadius: 16, borderCurve: 'continuous', paddingHorizontal: 16, paddingVertical: 14, fontSize: 17 },
  bar: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 28, borderTopWidth: StyleSheet.hairlineWidth },
});

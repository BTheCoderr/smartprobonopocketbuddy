import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CompositeScreenProps, useFocusEffect } from '@react-navigation/native';
import { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList, TabParamList } from '../navigation/types';
import { Button } from '../components/Button';
import { useToast } from '../components/Toast';
import { incidentVault } from '../features/incidents/vault';
import { vaultProblem, type VaultProblem } from '../features/incidents/messages';
import type { VaultContents } from '../features/incidents/store';
import { confirmExport } from '../features/timeline/confirmExport';
import { buildTimeline, groupByDay, noteExcerpt, sessionFacts, timeOf, type TimelineDay, type TimelineItem } from '../features/timeline/model';
import { useNotesAccess } from '../features/timeline/useNotesAccess';
import { usePlus } from '../features/plus';
import { sessionLimit } from '../features/plus/plus';
import { deleteEvent, loadSafetyEvents, type SafetyEvent } from '../storage/eventStorage';
import { deleteSingleRecording } from '../utils/recordingUtils';
import { haptics } from '../ui/haptics';
import { Row, Section, Segments } from '../ui/List';
import type { SymbolName } from '../ui/Symbol';
import { useTheme } from '../ui/theme';

type Props = CompositeScreenProps<BottomTabScreenProps<TabParamList, 'History'>, NativeStackScreenProps<RootStackParamList>>;
type Filter = 'all' | 'note' | 'session';
const FILTERS = [{ value: 'all', title: 'All' }, { value: 'note', title: 'Notes' }, { value: 'session', title: 'Sessions' }] as const;
const SESSION_SYMBOLS: Record<string, SymbolName> = { travel: 'car.fill', kid_track: 'figure.and.child.holdinghands' };

export function HistoryScreen({ navigation }: Props) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const { access, unlock } = useNotesAccess();
  const accessRef = useRef(access);
  accessRef.current = access;
  const [sessions, setSessions] = useState<SafetyEvent[] | null>(null);
  const [sessionsFailed, setSessionsFailed] = useState(false);
  const [notes, setNotes] = useState<VaultContents | null>(null);
  const [problem, setProblem] = useState<VaultProblem | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [selected, setSelected] = useState<ReadonlySet<string> | null>(null);
  const [busy, setBusy] = useState(false);
  const focused = useRef(false);
  /** Keeps the chosen records while the person looks at Plus. */
  const visitingPlus = useRef(false);
  const kept = Math.max(sessionLimit(usePlus()), sessions?.length ?? 0);

  const loadNotes = useCallback(async () => {
    try {
      const contents = await incidentVault.list();
      // Access can be lost while the vault is reading.
      if (accessRef.current !== 'open' || !focused.current) return;
      setNotes(contents); setProblem(null);
    } catch (error) { if (accessRef.current === 'open') { setNotes(null); setProblem(vaultProblem(error)); } }
  }, []);
  const loadSessions = useCallback(async () => { 
    try { setSessions(await loadSafetyEvents()); setSessionsFailed(false); } catch { setSessions([]); setSessionsFailed(true); }
  }, []);
  useFocusEffect(useCallback(() => {
    focused.current = true;
    void loadSessions();
    if (accessRef.current === 'open') void loadNotes();
    return () => { focused.current = false; if (!visitingPlus.current) setSelected(null); visitingPlus.current = false; };
  }, [loadNotes, loadSessions]));
  useEffect(() => {
    if (access === 'open') { if (focused.current) void loadNotes(); }
    // Drop decrypted text from memory, not only from view.
    else { setNotes(null); setProblem(null); setSelected(null); }
  }, [access, loadNotes]);

  const items = useMemo(() => buildTimeline(notes?.records ?? [], sessions ?? []), [notes, sessions]);
  const shown = useMemo(() => items.filter(item => filter === 'all' || item.kind === filter), [items, filter]);
  const days = useMemo(() => groupByDay(shown), [shown]);
  const chosen = selected ? shown.filter(item => selected.has(item.key)) : [];
  const loading = sessions === null || (access === 'open' && !notes && !problem) || access === 'checking';

  const open = (item: TimelineItem) => {
    if (!selected) {
      navigation.navigate('RecordDetail', { kind: item.kind, id: item.kind === 'note' ? item.note.id : item.session.id });
      return;
    }
    haptics.select();
    const next = new Set(selected);
    if (!next.delete(item.key)) next.add(item.key);
    setSelected(next);
  };
  const exportChosen = async () => {
    setBusy(true);
    await confirmExport(chosen, () => { visitingPlus.current = true; navigation.navigate('Plus'); });
    setBusy(false);
  };
  const deleteChosen = () => Alert.alert(
    chosen.length === 1 ? 'Delete this record?' : `Delete ${chosen.length} records?`,
    'Recordings saved with these sessions are deleted too. Copies you shared are not. This cannot be undone.',
    [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => void (async () => {
        setBusy(true);
        try {
          for (const item of chosen) {
            if (item.kind === 'note') await incidentVault.remove(item.note.id);
            else {
              if (item.session.recordingUri) await deleteSingleRecording(item.session.recordingUri);
              await deleteEvent(item.session.id);
            }
          }
          setSelected(null);
        } catch { toast.show({ type: 'error', message: 'Some records could not be deleted.' }); }
        finally { await Promise.all([loadSessions(), loadNotes()]); setBusy(false); }
      })() },
    ]);
  const openNotes = async () => {
    if (await unlock() === 'unavailable') Alert.alert('Could not unlock', 'Set a passcode in iPhone Settings, then try again. Your notes are still saved.');
  };

  const incomplete = !!notes && (notes.damaged.length > 0 || notes.unreadable > 0 || notes.legacyUnreadable);
  const header = (
    <View style={styles.header}>
      <View style={styles.titleRow}>
        <Text accessibilityRole="header" maxFontSizeMultiplier={1.4} style={[styles.title, { color: theme.text }]}>{selected ? `${chosen.length} selected` : 'Timeline'}</Text>
        {shown.length > 0 && (
          <Pressable accessibilityRole="button" hitSlop={12} disabled={busy} onPress={() => setSelected(selected ? null : new Set())}>
            <Text style={[styles.link, { color: theme.primaryAccent }]}>{selected ? 'Done' : 'Select'}</Text>
          </Pressable>
        )}
      </View>
      <Segments label="Show" options={FILTERS} value={filter} onChange={value => { setFilter(value); if (selected) setSelected(new Set()); }} />
      {filter !== 'note' && sessionsFailed && (
        <Section footer="They were not deleted. If this keeps happening, restart the app."><Row symbol="exclamationmark.triangle" title="Sessions could not be opened" value="Try again" chevron={false} onPress={() => void loadSessions()} /></Section>
      )}
      {filter !== 'session' && access === 'locked' && (
        <Section><Row symbol="lock.fill" title="Incident notes are locked" value="Unlock" chevron={false} onPress={() => void openNotes()} /></Section>
      )}
      {filter !== 'session' && problem && (
        <Section footer={problem.detail}><Row symbol="exclamationmark.triangle" title={problem.title} value="Try again" chevron={false} onPress={() => void loadNotes()} /></Section>
      )}
      {filter !== 'session' && incomplete && (
        <Section footer="They are not shown here or included in exports.">
          <Row symbol="exclamationmark.triangle" title="Some notes could not be opened" subtitle="See details in Incident notes" onPress={() => navigation.navigate('IncidentToolkit')} />
        </Section>
      )}
    </View>
  );
  const row = (item: TimelineItem) => (
    <Row key={item.key} subtitleLines={2} title={item.title} value={timeOf(item.at)}
      symbol={item.kind === 'note' ? 'note.text' : SESSION_SYMBOLS[item.session.scenario] ?? 'shield.lefthalf.filled'}
      subtitle={item.kind === 'note' ? noteExcerpt(item.note) : sessionFacts(item.session).join(', ') || 'No recording or location'}
      selected={selected ? selected.has(item.key) : undefined} disabled={busy} onPress={() => open(item)} />
  );
  const empty = loading ? <ActivityIndicator color={theme.primaryAccent} style={styles.spinner} /> : access === 'locked' && filter === 'note' || problem ? null : (
    <View style={styles.empty}>
      <Text style={[styles.emptyTitle, { color: theme.text }]}>{filter === 'session' ? 'No sessions yet' : filter === 'note' ? 'No notes yet' : 'Nothing saved yet'}</Text>
      <Text style={[styles.emptyText, { color: theme.textMuted }]}>Notes you save and sessions you finish appear here, in the order they were saved.</Text>
      {filter !== 'session' && <Button title="Write a note" variant="secondary" onPress={() => navigation.navigate('IncidentToolkit')} />}
    </View>
  );

  return (
    <View style={[styles.flex, { backgroundColor: theme.background }]}>
      <FlatList<TimelineDay> data={days} keyExtractor={day => day.key} ListHeaderComponent={header} ListEmptyComponent={empty}
        renderItem={({ item }) => <Section title={item.label}>{item.items.map(row)}</Section>}
        ListFooterComponent={days.length > 0 && filter !== 'note' ? <Text style={[styles.footnote, { color: theme.textMuted }]}>Ordered by when each record was saved. The app keeps your {kept} most recent sessions.</Text> : null}
        contentContainerStyle={[styles.content, { paddingTop: insets.top + 20 }]} />
      {selected && (
        <View style={[styles.toolbar, { backgroundColor: theme.surface, borderTopColor: theme.border }]}>
          <Button title="Delete" variant="secondary" style={styles.flex} textStyle={{ color: theme.error }} disabled={busy || chosen.length === 0} onPress={deleteChosen} />
          <Button title="Export PDF" style={styles.flex} loading={busy} disabled={chosen.length === 0} onPress={() => void exportChosen()} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { paddingHorizontal: 20, paddingBottom: 32, gap: 24 },
  header: { gap: 16 },
  titleRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', paddingHorizontal: 4 },
  title: { fontSize: 34, fontWeight: '700', letterSpacing: -0.6, flexShrink: 1 },
  link: { fontSize: 17, fontWeight: '600' },
  spinner: { marginTop: 40 },
  empty: { paddingTop: 48, paddingHorizontal: 16, gap: 8 },
  emptyTitle: { fontSize: 20, fontWeight: '700', textAlign: 'center' },
  emptyText: { fontSize: 16, lineHeight: 22, textAlign: 'center', marginBottom: 12 },
  footnote: { fontSize: 13, lineHeight: 18, paddingHorizontal: 16 },
  toolbar: { flexDirection: 'row', gap: 12, paddingHorizontal: 20, paddingVertical: 12, borderTopWidth: StyleSheet.hairlineWidth },
});

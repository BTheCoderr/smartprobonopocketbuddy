import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/types';
import { Button } from '../components/Button';
import { incidentVault } from '../features/incidents/vault';
import { vaultProblem } from '../features/incidents/messages';
import { confirmExport } from '../features/timeline/confirmExport';
import { buildTimeline, fullDate, sessionFacts, sessionType, type TimelineItem } from '../features/timeline/model';
import { useNotesAccess } from '../features/timeline/useNotesAccess';
import { deleteEvent, loadSafetyEvents, updateEventLabel, type SafetyEvent } from '../storage/eventStorage';
import { getMimeForUri, isVideoUri } from '../utils/media';
import { deleteSingleRecording } from '../utils/recordingUtils';
import { Row, Section } from '../ui/List';
import { useTheme } from '../ui/theme';

type Loaded = { item: TimelineItem } | { error: string } | null;

export function RecordDetailScreen({ navigation, route }: NativeStackScreenProps<RootStackParamList, 'RecordDetail'>) {
  const { kind, id } = route.params;
  const theme = useTheme();
  const { access, unlock } = useNotesAccess();
  const hidden = kind === 'note' && access !== 'open';
  const hiddenRef = useRef(hidden);
  hiddenRef.current = hidden;
  const [loaded, setLoaded] = useState<Loaded>(null);
  const [busy, setBusy] = useState(false);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);

  const load = useCallback(async () => {
    if (hiddenRef.current) return;
    let next: Loaded;
    try {
      const items = kind === 'note' ? buildTimeline((await incidentVault.list()).records.filter(note => note.id === id), [])
        : buildTimeline([], (await loadSafetyEvents()).filter(session => session.id === id));
      next = items[0] ? { item: items[0] } : { error: 'This record is no longer saved.' };
    } catch (error) { next = { error: kind === 'note' ? vaultProblem(error).detail : 'This session could not be opened. Nothing was deleted. Try again.' }; }
    if (mounted.current && !hiddenRef.current) setLoaded(next);
  }, [id, kind]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));
  useEffect(() => { if (hidden) setLoaded(null); else void load(); }, [hidden, load]);

  const item = !hidden && loaded && 'item' in loaded ? loaded.item : null;
  const remove = () => {
    if (!item) return;
    Alert.alert('Delete this record?', (item.kind === 'session' && item.session.recordingUri ? 'Its recording is deleted too. ' : '') + 'Copies you shared are not removed. This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => void (async () => {
        setBusy(true);
        try {
          if (item.kind === 'note') await incidentVault.remove(item.note.id);
          else {
            if (item.session.recordingUri) await deleteSingleRecording(item.session.recordingUri);
            await deleteEvent(item.session.id);
          }
          navigation.goBack();
        } catch { Alert.alert('Could not delete', 'Deletion is not confirmed. Please try again.'); }
        finally { if (mounted.current) setBusy(false); }
      })() },
    ]);
  };
  const exportRecord = async () => {
    if (!item) return;
    setBusy(true);
    await confirmExport([item], () => navigation.navigate('Plus'));
    if (mounted.current) setBusy(false);
  };

  if (kind === 'note' && access === 'locked') return (
    <View style={[styles.center, { backgroundColor: theme.background }]}>
      <Text style={[styles.title, { color: theme.text }]}>This note is locked</Text>
      <Button title="Unlock" onPress={() => void unlock().then(result => {
        if (result === 'unavailable') Alert.alert('Could not unlock', 'Set a passcode in iPhone Settings, then try again. Your notes are still saved.');
      })} />
    </View>
  );
  if (!item) return (
    <View style={[styles.center, { backgroundColor: theme.background }]}>
      {!hidden && loaded && 'error' in loaded ? <Text style={[styles.body, styles.centered, { color: theme.textMuted }]}>{loaded.error}</Text> : <ActivityIndicator color={theme.primaryAccent} />}
    </View>
  );
  const written = (label: string, value: string) => (
    <View style={styles.field} accessible>
      <Text style={[styles.label, { color: theme.textMuted }]}>{label}</Text>
      <Text selectable style={[styles.body, { color: value ? theme.text : theme.textMuted }]}>{value || 'Not entered'}</Text>
    </View>
  );
  return (
    <ScrollView style={{ backgroundColor: theme.background }} contentContainerStyle={styles.content}>
      <Text accessibilityRole="header" maxFontSizeMultiplier={1.4} style={[styles.title, { color: theme.text }]}>{item.title}</Text>
      {item.kind === 'note' ? <>
        <Section title="You wrote" footer="Shown exactly as you saved it.">
          {written('What happened', item.note.account)}
          {written('When', item.note.when)}
          {written('Where', item.note.where)}
          {written('Follow-up', item.note.followUp)}
        </Section>
        <Section title="Saved by this device" footer="From the device clock. It does not prove when an event happened.">
          <Row title="Created" value={fullDate(item.at)} />
          <Row title="Last edited" value={item.note.updatedAt === item.note.createdAt ? 'Not edited' : fullDate(item.note.updatedAt)} />
          {item.note.origin === 'watch' && <Row title="Captured on" value="Apple Watch" />}
        </Section>
        <Section><Row symbol="square.and.pencil" title="Edit in Incident notes" onPress={() => navigation.navigate('IncidentToolkit')} /></Section>
      </> : <SessionBody session={item.session} at={item.at} busy={busy} reload={load} />}
      <Section>
        <Row symbol="square.and.arrow.up" title="Export as PDF" chevron={false} busy={busy} onPress={() => void exportRecord()} />
        <Row symbol="trash" title="Delete record" destructive disabled={busy} onPress={remove} />
      </Section>
    </ScrollView>
  );
}

function SessionBody({ session, at, busy, reload }: { session: SafetyEvent; at: string | null; busy: boolean; reload: () => Promise<void> }) {
  const uri = session.recordingUri;
  const video = !!uri && isVideoUri(uri);
  const [exists, setExists] = useState<boolean | null>(null);
  const player = useAudioPlayer(uri && !video ? uri : null);
  const status = useAudioPlayerStatus(player);
  useEffect(() => {
    let active = true;
    if (uri) void FileSystem.getInfoAsync(uri).then(info => { if (active) setExists(info.exists); }).catch(() => { if (active) setExists(false); });
    return () => { active = false; };
  }, [uri]);
  useFocusEffect(useCallback(() => () => { try { player.pause(); } catch { /* The player is already released. */ } }, [player]));

  const play = async () => {
    if (status.playing) { player.pause(); return; }
    if (status.didJustFinish || (status.duration > 0 && status.currentTime >= status.duration - 0.05)) await player.seekTo(0);
    player.play();
  };
  const share = async () => {
    try { await Sharing.shareAsync(uri!, { mimeType: getMimeForUri(uri!) }); }
    catch { Alert.alert('Could not open sharing', 'Your recording is still saved.'); }
  };
  const rename = () => Alert.prompt('Name this session', undefined, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Save', isPreferred: true, onPress: (name?: string) => void updateEventLabel(session.id, name ?? '').then(reload).catch(() => Alert.alert('Could not save the name', 'Please try again.')) },
  ], 'plain-text', session.label ?? '');
  const removeRecording = () => Alert.alert('Delete this recording?', 'The session stays in your timeline. Copies you shared are not removed.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: () => void deleteSingleRecording(uri!, session.id).then(reload).catch(() => Alert.alert('Could not delete', 'Deletion is not confirmed. Please try again.')) },
  ]);
  const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
  const points = session.route?.length ?? 0;
  return <>
    <Section title="Saved by this device" footer="From the device clock and location, which can be wrong.">
      <Row title="Type" value={sessionType(session)} />
      <Row title="Saved" value={fullDate(at)} />
      {points > 0 && <Row title="Location points" value={String(points)} />}
      {session.locationLink && <Row symbol="map" title="Open location in Maps" onPress={() => void Linking.openURL(session.locationLink!).catch(() => Alert.alert('Could not open the map'))} />}
      <Row symbol="pencil" title="Rename session" chevron={false} disabled={busy} onPress={rename} />
    </Section>
    {uri && (
      <Section title="Recording" footer={exists === false ? 'The recording file is not on this iPhone.' : video ? 'To watch the video, share it to Photos or Files.' : undefined}>
        {!video && <Row symbol={status.playing ? 'pause.fill' : 'play.fill'} title={status.playing ? 'Pause' : 'Play'} chevron={false} disabled={!exists}
          value={status.duration > 0 ? `${clock(status.currentTime)} / ${clock(status.duration)}` : undefined} onPress={() => void play()} />}
        <Row symbol="square.and.arrow.up" title={`Share ${sessionFacts(session)[0].toLowerCase()}`} chevron={false} disabled={!exists || busy} onPress={() => void share()} />
        <Row symbol="trash" title="Delete recording" destructive disabled={busy} onPress={removeRecording} />
      </Section>
    )}
  </>;
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 48, gap: 24 },
  center: { flex: 1, justifyContent: 'center', padding: 32, gap: 20 },
  centered: { textAlign: 'center' },
  title: { fontSize: 28, fontWeight: '700', letterSpacing: -0.5, paddingHorizontal: 4 },
  field: { paddingHorizontal: 16, paddingVertical: 12, gap: 3 },
  label: { fontSize: 13 },
  body: { fontSize: 17, lineHeight: 24 },
});

import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, useColorScheme, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import * as Sharing from 'expo-sharing';
import { clock, localTime } from '../features/watch/contract';
import { deleteWatchVoice, importFromWatch, listWatchVoice } from '../features/watch';
import { pocketWatch, type WatchStatus } from '../features/watch/native';
import { colors } from '../theme/colors';

type Voice = Awaited<ReturnType<typeof listWatchVoice>>[number];

function statusText(status: WatchStatus | null): { title: string; detail: string } {
  if (!status?.supported) return { title: 'Not available', detail: 'Apple Watch needs the current App Store build on an iPhone.' };
  if (!status.paired) return { title: 'No Apple Watch paired', detail: 'Pair a watch in the Watch app on this iPhone.' };
  if (!status.installed) return { title: 'PocketBuddy isn’t on your watch', detail: 'Open the Watch app on this iPhone and install PocketBuddy.' };
  return { title: 'Ready', detail: 'Records reach this iPhone when your watch connects, even if PocketBuddy is closed.' };
}

export function WatchScreen() {
  const theme = useColorScheme() === 'dark' ? colors.dark : colors.light;
  const [status, setStatus] = useState<WatchStatus | null>(null);
  const [waiting, setWaiting] = useState(0);
  const [voices, setVoices] = useState<Voice[]>([]);
  const [playing, setPlaying] = useState<string | null>(null);
  const player = useAudioPlayer(null);
  const playback = useAudioPlayerStatus(player);

  const refresh = useCallback(async () => {
    try { setStatus(pocketWatch?.status() ?? null); } catch { setStatus(null); }
    setWaiting((await importFromWatch()).waiting);
    try { setVoices(await listWatchVoice()); } catch { /* keep the last list */ }
  }, []);
  useEffect(() => {
    void refresh();
    const subscription = pocketWatch?.addListener('onChange', () => void refresh());
    return () => subscription?.remove();
  }, [refresh]);
  useEffect(() => { if (playback.didJustFinish) setPlaying(null); }, [playback.didJustFinish]);

  const toggle = async (id: string) => {
    if (playing === id) { player.pause(); setPlaying(null); return; }
    try {
      const uri = await pocketWatch?.audioUri(id);
      if (!uri) throw new Error('missing');
      await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false });
      player.replace({ uri });
      player.play();
      setPlaying(id);
    } catch { Alert.alert('Couldn’t play this recording', 'It is still saved. Try again.'); }
  };
  const share = async (id: string) => {
    try {
      const uri = await pocketWatch?.audioUri(id);
      if (!uri) throw new Error('missing');
      await Sharing.shareAsync(uri, { mimeType: 'audio/aac', UTI: 'public.aac-audio' });
    } catch { Alert.alert('Couldn’t open sharing', 'The recording is still saved.'); }
  };
  const remove = (id: string) => Alert.alert('Delete this recording?', 'This removes the audio from this iPhone. The incident note stays.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: async () => {
      if (playing === id) { player.pause(); setPlaying(null); }
      try { await deleteWatchVoice(id); setVoices(list => list.filter(v => v.id !== id)); }
      catch { Alert.alert('Couldn’t delete', 'The recording is still saved. Try again.'); }
    } },
  ]);

  const { title, detail } = statusText(status);
  const icon = (name: React.ComponentProps<typeof Ionicons>['name'], label: string, onPress: () => void) => (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={6}
      style={({ pressed }) => [styles.icon, { opacity: pressed ? 0.5 : 1 }]}>
      <Ionicons name={name} size={22} color={theme.primaryAccent}/>
    </Pressable>
  );
  return (
    <ScrollView style={{ backgroundColor: theme.background }} contentContainerStyle={styles.content}>
      <View style={styles.block} accessible>
        <Text style={[styles.title, { color: theme.text }]}>{title}</Text>
        <Text style={[styles.body, { color: theme.textMuted }]}>{detail}</Text>
        {waiting > 0 && <Text style={[styles.body, { color: theme.text }]}>
          {waiting === 1 ? '1 record from your watch is' : `${waiting} records from your watch are`} stored on this iPhone but not yet in your incidents. Nothing has been lost.
        </Text>}
      </View>
      <View style={styles.block}>
        <Text accessibilityRole="header" style={[styles.section, { color: theme.text }]}>Watch recordings</Text>
        {voices.length === 0 ? <Text style={[styles.body, { color: theme.textMuted }]}>Recordings you make on your watch appear here.</Text>
          : voices.map(v => {
            const when = v.capturedAt ? localTime(v.capturedAt, v.timeZone ?? 'UTC') : 'Apple Watch recording';
            return <View key={v.id} style={[styles.row, { borderTopColor: theme.border }]}>
              {icon(playing === v.id ? 'pause-circle' : 'play-circle', `${playing === v.id ? 'Pause' : 'Play'} recording, ${when}`, () => void toggle(v.id))}
              <View style={styles.grow}>
                <Text style={[styles.rowTitle, { color: theme.text }]}>{when}</Text>
                {v.seconds !== undefined && <Text style={[styles.caption, { color: theme.textMuted }]}>{clock(v.seconds)}</Text>}
              </View>
              {icon('share-outline', `Share recording, ${when}`, () => void share(v.id))}
              {icon('trash-outline', `Delete recording, ${when}`, () => remove(v.id))}
            </View>;
          })}
      </View>
      <Text style={[styles.caption, { color: theme.textMuted }]}>
        The check-in timer on your watch reminds only you. PocketBuddy doesn’t contact anyone or dispatch help.
      </Text>
    </ScrollView>
  );
}
const styles = StyleSheet.create({
  content: { padding: 20, paddingBottom: 48, gap: 28 },
  block: { gap: 6 },
  title: { fontSize: 28, fontWeight: '700', letterSpacing: -0.4 },
  section: { fontSize: 20, fontWeight: '600', marginBottom: 4 },
  body: { fontSize: 16, lineHeight: 23 },
  caption: { fontSize: 13, lineHeight: 19 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 60, borderTopWidth: StyleSheet.hairlineWidth },
  rowTitle: { fontSize: 16, fontWeight: '500' },
  icon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  grow: { flex: 1 },
});

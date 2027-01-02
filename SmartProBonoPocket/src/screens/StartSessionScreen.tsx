import React, { useEffect, useRef, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { StackActions, usePreventRemove } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/types';
import { Button } from '../components/Button';
import { startSession } from '../services/sessionService';
import { getCalmGuidanceEnabled, getRecordingEnabled } from '../storage/settingsStorage';
import { haptics } from '../ui/haptics';
import { Segments } from '../ui/List';
import { Symbol, type SymbolName } from '../ui/Symbol';
import { useTheme } from '../ui/theme';

type ArrivalChoice = 0 | 15 | 30 | 60;
const ARRIVAL = [{ value: 0, title: 'None' }, { value: 15, title: '15 min' }, { value: 30, title: '30 min' }, { value: 60, title: '1 hour' }] as const;
const MODES = {
  safety: { title: 'Start Safety Mode?', location: 'Prepares a message with your location for you to send' },
  travel: { title: 'Start Travel Mode?', location: 'Saves your route on this iPhone' },
  kid_track: { title: 'Start Kid Track?', location: 'Saves your route and prepares a message for you to send' },
} as const;

/** Says what a session will do before it starts. Nothing is recorded or located until Start is tapped. */
export function StartSessionScreen({ navigation, route }: NativeStackScreenProps<RootStackParamList, 'StartSession'>) {
  const { mode, scheduled } = route.params;
  const theme = useTheme();
  const [preferences, setPreferences] = useState<{ recording: boolean; guidance: boolean } | null>(null);
  const [arrival, setArrival] = useState<ArrivalChoice>(0);
  const [starting, setStarting] = useState(false);
  const startingRef = useRef(false);
  usePreventRemove(starting, () => undefined);

  useEffect(() => {
    let active = true;
    void Promise.all([getRecordingEnabled().catch(() => false), getCalmGuidanceEnabled().catch(() => true)])
      .then(([recording, guidance]) => { if (active) setPreferences({ recording, guidance }); });
    return () => { active = false; };
  }, []);

  const begin = async () => {
    if (startingRef.current || !preferences) return;
    startingRef.current = true;
    setStarting(true);
    const arrivalCheckMinutes = mode === 'travel' && arrival !== 0 ? arrival : null;
    try {
      const { locationLink } = await startSession(mode, {
        ...(mode === 'travel' ? { arrivalCheckMinutes } : {}),
        recordingEnabled: preferences.recording,
        calmGuidanceEnabled: preferences.guidance,
        recordingMode: mode === 'travel' ? 'video' : 'audio',
      });
      haptics.success();
      setStarting(false);
      // Wait for the sheet to be dismissible again before replacing it.
      requestAnimationFrame(() => navigation.dispatch(StackActions.replace('Active', {
        sessionMode: mode, locationLink: locationLink ?? undefined, ...(mode === 'travel' ? { arrivalCheckMinutes } : {}),
      })));
    } catch {
      startingRef.current = false;
      setStarting(false);
      Alert.alert('Could not start', 'Please try again.');
    }
  };

  const line = (symbol: SymbolName, text: string) => (
    <View style={styles.line}>
      <Symbol name={symbol} color={theme.primaryAccent} />
      <Text style={[styles.body, { color: theme.text }]}>{text}</Text>
    </View>
  );
  return (
    <View style={styles.content}>
      <Text accessibilityRole="header" maxFontSizeMultiplier={1.4} style={[styles.title, { color: theme.text }]}>{MODES[mode].title}</Text>
      {scheduled && <Text style={[styles.body, { color: theme.textMuted }]}>It&apos;s time for your scheduled Kid Track session.</Text>}
      <View style={styles.lines}>
        {line('location.fill', MODES[mode].location)}
        {preferences && line(mode === 'travel' ? 'video' : 'waveform', preferences.recording ? `Asks to record ${mode === 'travel' ? 'video' : 'audio'}` : 'Does not record. You can change this in Settings.')}
        {preferences?.guidance && line('text.bubble', 'Shows calm guidance on screen')}
      </View>
      {mode === 'travel' && (
        <View style={styles.arrival}>
          <Text style={[styles.label, { color: theme.text }]}>Arrival check</Text>
          <Segments label="Arrival check" options={ARRIVAL} value={arrival} onChange={setArrival} />
        </View>
      )}
      <View style={styles.buttons}>
        <Button title="Start" onPress={() => void begin()} loading={starting} disabled={starting || !preferences} />
        <Button title={scheduled ? 'Not now' : 'Cancel'} variant="ghost" onPress={() => navigation.goBack()} disabled={starting} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 24, paddingTop: 32, paddingBottom: 24, gap: 20 },
  title: { fontSize: 26, fontWeight: '700', letterSpacing: -0.4 },
  lines: { gap: 14 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  body: { fontSize: 17, lineHeight: 23, flexShrink: 1 },
  arrival: { gap: 10 },
  label: { fontSize: 15, fontWeight: '600' },
  buttons: { gap: 4 },
});

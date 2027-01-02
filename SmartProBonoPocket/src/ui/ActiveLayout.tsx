import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from '../components/Button';
import { Row, Section } from './List';
import { useTheme } from './theme';

type Props = {
  time: string;
  /** What is really happening now, such as "Recording audio" or "Not recording". */
  status: string;
  recording: boolean;
  onRetryRecording?: () => void;
  points: number | null;
  position?: { lat: number; lng: number } | null;
  arrival?: string | null;
  guidance?: { steps: readonly string[]; script: string } | null;
  endTitle: string;
  ending: boolean;
  onEnd: () => void;
  /** Camera preview. Always rendered in the same place so it never restarts mid-recording. */
  children?: React.ReactNode;
};

/** The running session. Content scrolls; the End button stays in reach at every text size. */
export function ActiveLayout({ time, status, recording, onRetryRecording, points, position, arrival, guidance, endTitle, ending, onEnd, children }: Props) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.flex, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.clock}>
          <Text maxFontSizeMultiplier={1.4} accessibilityLabel={`Session time ${time}`} style={[styles.time, { color: theme.text }]}>{time}</Text>
          <View style={styles.status}>
            {recording && <View style={[styles.dot, { backgroundColor: theme.recordingDot }]} />}
            <Text accessibilityLiveRegion="polite" style={[styles.statusText, { color: recording ? theme.text : theme.textMuted }]}>{status}</Text>
          </View>
        </View>
        <View>{children}</View>
        <Section>
          {onRetryRecording && <Row symbol="exclamationmark.triangle" title="Recording didn't start" value="Try again" chevron={false} onPress={onRetryRecording} />}
          <Row symbol="location.fill" title={points === null ? 'Starting location' : points === 0 ? 'Waiting for your location' : 'Saving your route'}
            subtitle={position ? `${position.lat.toFixed(4)}, ${position.lng.toFixed(4)}` : undefined}
            value={points ? `${points} ${points === 1 ? 'point' : 'points'}` : undefined} />
          {!!arrival && <Row symbol="timer" title="Arrival check" value={arrival} />}
        </Section>
        {guidance && <>
          <Section title="Stay calm">{guidance.steps.map(step => <Row key={step} title={step} />)}</Section>
          <Section title="You can say">
            <Text style={[styles.script, { color: theme.text }]}>{guidance.script}</Text>
          </Section>
        </>}
      </ScrollView>
      <View style={[styles.footer, { paddingBottom: insets.bottom + 12, backgroundColor: theme.background, borderTopColor: theme.border }]}>
        <Button title={endTitle} onPress={onEnd} loading={ending} disabled={ending} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 32, gap: 24 },
  clock: { alignItems: 'center', gap: 4 },
  time: { fontSize: 64, fontWeight: '300', letterSpacing: -1, fontVariant: ['tabular-nums'] },
  status: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  statusText: { fontSize: 17, flexShrink: 1, textAlign: 'center' },
  script: { fontSize: 20, lineHeight: 28, padding: 16 },
  footer: { paddingHorizontal: 20, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth },
});

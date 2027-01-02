import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, useColorScheme, View } from 'react-native';
import { colors } from '../../theme/colors';
import { MAX_MODEL_TEXT, MAX_TEXT, reviewSource, type Review, type ReviewTask } from './review';
import { onDeviceModelAvailable, selectOnDevice } from './native';

const FALLBACK: Record<NonNullable<Review['reason']>, string> = {
  'not-requested': 'Offline review selected.',
  unavailable: 'On-device model unavailable. Offline review used.',
  'too-long': 'Input is too long for model review. Offline review used without truncating your text.',
  'invalid-selection': 'The model did not return a valid selection. Offline review used.',
  'model-failed': 'On-device model could not finish. Offline review used.',
};
export function ReviewPanel({ source, task }: { source: string; task: ReviewTask }) {
  const theme = useColorScheme() === 'dark' ? colors.dark : colors.light;
  const [result, setResult] = useState<{ source: string; review: Review } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const work = useRef(0);
  const active = useRef(true);
  const running = useRef(false);
  useEffect(() => { active.current = true; return () => { active.current = false; work.current++; }; }, []);
  useEffect(() => { work.current++; setResult(null); setError(false); }, [source, task]);
  const available = onDeviceModelAvailable();
  const enabled = !!source.trim() && source.length <= MAX_TEXT && !busy;
  const run = async (consent: boolean) => {
    if (!enabled || running.current) return;
    const id = ++work.current;
    running.current = true;
    setBusy(true); setError(false); setResult(null);
    try {
      const review = await reviewSource(source, task, { consent, selector: onDeviceModelAvailable() ? selectOnDevice : undefined });
      if (active.current && id === work.current) setResult({ source, review });
    } catch {
      if (active.current && id === work.current) setError(true);
    } finally {
      running.current = false;
      if (active.current) setBusy(false);
    }
  };
  const button = (title: string, ai: boolean, disabled: boolean) => (
    <Pressable onPress={() => void run(ai)} disabled={disabled} accessibilityRole="button" accessibilityState={{ disabled }}
      style={({pressed}) => [styles.button, { opacity: disabled ? 0.45 : pressed ? 0.75 : 1, borderColor: theme.border, backgroundColor: ai ? '#0F4350' : theme.surface }]}>
      <Text style={[styles.buttonLabel, { color: ai ? '#FFFFFF' : theme.text }]}>{title}</Text>
    </Pressable>
  );
  return <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
    <Text accessibilityRole="header" style={[styles.heading, { color: theme.text }]}>Review highlights</Text>
    <Text style={[styles.body, { color: theme.textMuted }]}>Select how to review the text above. Nothing is sent to a server. Highlights are original excerpts, not verified conclusions.</Text>
    {button('Review offline', false, !enabled)}
    {available ? <>
      <Text style={[styles.body, { color: theme.textMuted }]}>Use Apple Intelligence to select excerpts from this text on your device. Review the complete original for context.</Text>
      {button('Use on-device AI', true, !enabled || source.length > MAX_MODEL_TEXT)}
      {source.length > MAX_MODEL_TEXT && <Text style={[styles.body, { color: theme.textMuted }]}>For AI review, use a shorter section. Offline review is still available.</Text>}
    </> : <Text style={[styles.body, { color: theme.textMuted }]}>AI is not available in this build or on this device. Offline review works without it.</Text>}
    {busy && <ActivityIndicator accessibilityLabel="Reviewing text" color={theme.primaryAccent}/>}
    {error && <Text accessibilityRole="alert" style={[styles.body, { color: theme.error }]}>Could not review this text. Check the length and try again.</Text>}
    {result?.source === source && <View style={styles.results}>
      <Text accessibilityRole="header" style={[styles.heading, { color: theme.text }]}>{result.review.mode === 'on-device-ai' ? 'On-device AI selection' : 'Offline selection'}</Text>
      {result.review.reason && <Text style={[styles.body, { color: theme.textMuted }]}>{FALLBACK[result.review.reason]}</Text>}
      {result.review.highlights.length === 0 ? <Text style={[styles.body, { color: theme.textMuted }]}>No obvious date or action language was selected. Read the entire original; important details may be missed.</Text> :
        result.review.highlights.map(h => <View key={h.id} style={[styles.quote, { borderLeftColor: theme.primaryAccent }]}>
          <Text selectable style={[styles.body, { color: theme.text }]}>{h.text}</Text>
        </View>)}
      <Text style={[styles.body, { color: theme.textMuted }]}>Selection may miss important information. No deadline, legal status, or authenticity has been determined.</Text>
    </View>}
  </View>;
}
const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 20, padding: 16, gap: 12 },
  heading: { fontSize: 18, fontWeight: '700' },
  body: { fontSize: 15, lineHeight: 22 },
  button: { minHeight: 48, borderWidth: 1, borderRadius: 12, padding: 12, justifyContent: 'center', alignItems: 'center' },
  buttonLabel: { fontSize: 16, fontWeight: '700', textAlign: 'center' },
  results: { gap: 10 },
  quote: { borderLeftWidth: 3, paddingLeft: 12, paddingVertical: 6 },
});

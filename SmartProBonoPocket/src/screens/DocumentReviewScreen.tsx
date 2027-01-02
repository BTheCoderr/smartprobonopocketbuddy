import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, useColorScheme, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as FileSystem from 'expo-file-system/legacy';
import { useHeaderHeight } from '@react-navigation/elements';
import { useIsFocused } from '@react-navigation/native';
import { colors } from '../theme/colors';
import { MAX_TEXT } from '../features/intelligence/review';
import { nativeScannerAvailable, recognizeDocument } from '../features/intelligence/native';
import { ReviewPanel } from '../features/intelligence/ReviewPanel';

export function DocumentReviewScreen() {
  const theme = useColorScheme() === 'dark' ? colors.dark : colors.light;
  const focused = useIsFocused();
  const headerHeight = useHeaderHeight();
  const [text, setText] = useState('');
  const [fromCamera, setFromCamera] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView>(null);
  const busyRef = useRef(false);
  const mounted = useRef(true);
  const cleanupPending = useRef<string | null>(null);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (cleanupPending.current) void FileSystem.deleteAsync(cleanupPending.current, { idempotent: true }).catch(() => {});
    };
  }, []);
  const openCamera = async () => {
    if (busyRef.current || cleanupPending.current || !nativeScannerAvailable()) return;
    try {
      const status = permission?.granted ? permission : await requestPermission();
      if (!mounted.current) return;
      if (!status.granted) { setMessage('Camera access was not granted. You can still paste text.'); return; }
      setReady(false); setCameraOpen(true); setMessage('');
    } catch {
      if (mounted.current) setMessage('Could not access camera. You can still paste text.');
    }
  };
  const startScanner = () => {
    if (text.trim()) Alert.alert('Replace current text?', 'A successful scan will replace the current document text.', [
      { text: 'Cancel', style: 'cancel' }, { text: 'Scan', onPress: () => void openCamera() },
    ]);
    else void openCamera();
  };
  const scan = async () => {
    if (!cameraRef.current || busyRef.current || !ready) return;
    busyRef.current = true; setBusy(true); setMessage('');
    let uri: string | undefined;
    let output: string | undefined;
    let failure = '';
    try {
      const photo = await cameraRef.current.takePictureAsync({ quality: 0.8 });
      uri = photo?.uri;
      if (!uri) throw new Error('No photo');
      cleanupPending.current = uri;
      const recognized = await recognizeDocument(uri);
      if (!recognized.trim() || recognized.length > MAX_TEXT) throw new Error('Invalid text');
      output = recognized;
    } catch { failure = 'Could not read this page. Try clearer lighting or paste a shorter section.'; }
    finally {
      if (uri) {
        try { await FileSystem.deleteAsync(uri, { idempotent: true }); if (cleanupPending.current === uri) cleanupPending.current = null; }
        catch { failure = 'The temporary camera image could not be deleted. Retry cleanup before scanning again.'; }
      }
      busyRef.current = false;
      if (mounted.current) {
        if (output !== undefined) { setText(output); setFromCamera(true); }
        setMessage(failure); setCameraOpen(false); setReady(false); setBusy(false);
      }
    }
  };
  const retryCleanup = async () => {
    const uri = cleanupPending.current;
    if (!uri || busyRef.current) return;
    busyRef.current = true; setBusy(true);
    try {
      await FileSystem.deleteAsync(uri, { idempotent: true });
      cleanupPending.current = null;
      if (mounted.current) setMessage('Temporary photo deleted.');
    } catch {
      if (mounted.current) setMessage('Could not delete the temporary photo. Try again.');
    } finally { busyRef.current = false; if (mounted.current) setBusy(false); }
  };
  const button = (title: string, onPress: () => void, primary = false, disabled = false) => (
    <Pressable accessibilityRole="button" accessibilityState={{disabled}} disabled={disabled} onPress={onPress}
      style={({pressed}) => [styles.button, { backgroundColor: primary ? '#0F4350' : theme.surface, borderColor: theme.border, opacity: disabled ? 0.45 : pressed ? 0.75 : 1 }]}>
      <Text style={[styles.buttonLabel, { color: primary ? '#FFFFFF' : theme.text }]}>{title}</Text>
    </Pressable>
  );
  return <KeyboardAvoidingView style={[styles.flex, { backgroundColor: theme.background }]} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={headerHeight}>
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
      <Text accessibilityRole="header" style={[styles.heading, { color: theme.text }]}>Document review</Text>
      <Text style={[styles.body, { color: theme.textMuted }]}>Review a notice, ticket or letter. Paste a section or scan one page. Text stays in this screen, is not saved by this app, and is not sent to a server.</Text>
      {cameraOpen && focused && <View style={styles.camera}>
        <CameraView ref={cameraRef} style={styles.flex} facing="back" onCameraReady={() => setReady(true)}
          onMountError={() => { setCameraOpen(false); setReady(false); setMessage('Camera could not open. Paste text instead.'); }}/>
      </View>}
      {cameraOpen ? <>
        {button(busy ? 'Reading page…' : 'Capture and read page', () => void scan(), true, !ready || busy)}
        {button('Close camera', () => { setCameraOpen(false); setReady(false); }, false, busy)}
      </> : <>
        {nativeScannerAvailable() ? button('Scan with camera', startScanner, false, busy || !!cleanupPending.current) :
          <Text style={[styles.body, { color: theme.textMuted }]}>Camera text recognition requires a new iOS build. Paste text to review now.</Text>}
        {!!cleanupPending.current && button('Retry temporary photo deletion', () => void retryCleanup(), false, busy)}
      </>}
      {busy && <ActivityIndicator color={theme.primaryAccent} accessibilityLabel="Processing document"/>}
      {!!message && <Text accessibilityRole="alert" style={[styles.body, { color: theme.text }]}>{message}</Text>}
      {fromCamera && <Text style={[styles.body, { color: theme.textMuted }]}>OCR can misread or reorder text, especially dates and amounts. Correct it against the original before review.</Text>}
      <Text accessibilityRole="header" style={[styles.section, { color: theme.text }]}>Document text</Text>
      <TextInput accessibilityLabel="Document text" style={[styles.input, { backgroundColor: theme.surface, borderColor: theme.border, color: theme.text }]}
        multiline editable={!busy && !cameraOpen} value={text} onChangeText={value => { setText(value); setMessage(''); }} maxLength={MAX_TEXT}
        autoCorrect={false} autoCapitalize="none" spellCheck={false} textContentType="none"
        placeholder="Paste text from your document…" placeholderTextColor={theme.textMuted} textAlignVertical="top"/>
      <Text style={[styles.body, { color: theme.textMuted }]}>{text.length} / {MAX_TEXT} characters. For longer documents, review one section at a time.</Text>
      {text.length === MAX_TEXT && <Text style={[styles.body, { color: theme.textMuted }]}>Text limit reached. Compare against the original; additional pasted text may not be included.</Text>}
      {button('Clear text', () => { setText(''); setFromCamera(false); setMessage(''); }, false, !text || busy || cameraOpen)}
      {!cameraOpen && !busy && <ReviewPanel source={text} task="document"/>}
      <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <Text accessibilityRole="header" style={[styles.section, { color: theme.text }]}>Before you act</Text>
        {['Check the sender using a trusted contact method.', 'Compare dates, names, amounts and requested actions with the original.', 'Keep the original document and contact the issuing organization or a qualified professional if unsure.'].map(item =>
          <Text key={item} style={[styles.body, { color: theme.text }]}>• {item}</Text>)}
        <Text style={[styles.body, { color: theme.textMuted }]}>This review is not legal advice and does not determine whether a notice is valid or calculate a deadline.</Text>
      </View>
    </ScrollView>
  </KeyboardAvoidingView>;
}
const styles = StyleSheet.create({
  flex: { flex: 1 }, content: { padding: 20, gap: 14, paddingBottom: 48 },
  heading: { fontSize: 31, fontWeight: '800', letterSpacing: -0.8 },
  section: { fontSize: 17, fontWeight: '700' },
  body: { fontSize: 15, lineHeight: 22 },
  camera: { height: 300, borderRadius: 16, overflow: 'hidden', backgroundColor: '#000000' },
  input: { minHeight: 160, borderWidth: 1, borderRadius: 14, padding: 14, fontSize: 16 },
  button: { minHeight: 48, padding: 12, borderWidth: 1, borderRadius: 12, justifyContent: 'center', alignItems: 'center' },
  buttonLabel: { fontSize: 16, fontWeight: '700', textAlign: 'center' },
  card: { padding: 16, borderWidth: 1, borderRadius: 18, gap: 10 },
});

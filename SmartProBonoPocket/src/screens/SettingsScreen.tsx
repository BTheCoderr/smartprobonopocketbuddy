import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useToast } from '../components/Toast';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CompositeNavigationProp, useFocusEffect } from '@react-navigation/native';
import { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { TabParamList, RootStackParamList } from '../navigation/types';
import { getEmergencyContact } from '../storage/contactStorage';
import {
  getRecordingEnabled,
  setRecordingEnabled,
  getAutoShare,
  setAutoShare,
  getPresetMode,
  setPresetMode,
  getCalmGuidanceEnabled,
  setCalmGuidanceEnabled,
  type PresetMode,
} from '../storage/settingsStorage';
import { deleteAllRecordings, resetAppForScreenshots } from '../utils/recordingUtils';
import { Row, Section, Segments, SwitchRow } from '../ui/List';
import { useTheme } from '../ui/theme';
import { plus, usePlus } from '../features/plus';

const PRESETS = [{ value: 'audio', title: 'Audio' }, { value: 'video', title: 'Video' }, { value: 'both', title: 'Both' }, { value: 'auto', title: 'Auto' }] as const;

type Props = {
  navigation: CompositeNavigationProp<
    BottomTabNavigationProp<TabParamList, 'Settings'>,
    NativeStackNavigationProp<RootStackParamList>
  >;
};

export function SettingsScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const [recordingOn, setRecordingOn] = useState(false);
  const [recordingSaving, setRecordingSaving] = useState(false);
  const recordingSaveRef = useRef(false);
  const [autoShareOn, setAutoShareOn] = useState(false);
  const [hasContact, setHasContact] = useState(false);
  const [preset, setPreset] = useState<PresetMode>('audio');
  const [calmGuidanceOn, setCalmGuidanceOn] = useState(true);

  useEffect(() => {
    getEmergencyContact().then((c) => setHasContact(!!c));
  }, []);
  const theme = useTheme();
  const plusState = usePlus();

  const refreshSettings = useCallback(() => {
    void getEmergencyContact().then((c) => setHasContact(!!c));
    void getRecordingEnabled().then(value => { if (!recordingSaveRef.current) setRecordingOn(value); }).catch(() => setRecordingOn(false));
    void getAutoShare().then(setAutoShareOn);
    void getPresetMode().then(setPreset);
    void getCalmGuidanceEnabled().then(setCalmGuidanceOn);
  }, []);

  useFocusEffect(
    useCallback(() => {
      refreshSettings();
    }, [refreshSettings])
  );

  const handleRecordingToggle = async (v: boolean) => {
    if (recordingSaveRef.current) return;
    recordingSaveRef.current = true;
    setRecordingSaving(true);
    try {
      await setRecordingEnabled(v);
      setRecordingOn(v);
    } catch {
      setRecordingOn(await getRecordingEnabled());
      Alert.alert('Could not save recording preference', 'The change was not confirmed. Please try again before starting a recording session.');
    } finally {
      recordingSaveRef.current = false;
      setRecordingSaving(false);
    }
  };

  const handleAutoShareToggle = (v: boolean) => {
    setAutoShareOn(v);
    setAutoShare(v);
  };

  const handleCalmGuidanceToggle = (v: boolean) => {
    setCalmGuidanceOn(v);
    setCalmGuidanceEnabled(v);
  };

  const handleDeleteRecordings = () => {
    Alert.alert(
      'Delete all recordings',
      'This will delete all recording files. Your sessions (dates, times, locations) will be kept. You can delete single records in Timeline.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete recordings',
          style: 'destructive',
          onPress: () => {
            deleteAllRecordings()
              .then(() => toast.show({ type: 'success', message: 'All recordings have been deleted.' }))
              .catch((err) => {
                console.error('deleteAllRecordings failed:', err);
                toast.show({ type: 'error', message: 'Could not delete. Please try again.' });
              });
          },
        },
      ]
    );
  };

  const handleEraseEverything = () => {
    Alert.alert(
      'Erase all app data?',
      'This deletes your notes, sessions, recordings, contacts and settings from this iPhone. Copies you shared and older backups are not removed. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Erase all data',
          style: 'destructive',
          onPress: () => {
            resetAppForScreenshots()
              .then(() => {
                navigation
                  .getParent<NativeStackNavigationProp<RootStackParamList>>()
                  ?.reset({ index: 0, routes: [{ name: 'Gate' }] });
              })
              .catch(() => toast.show({ type: 'error', message: 'Some data may not have been erased. Please try again.' }));
          },
        },
      ]
    );
  };

  return (
    <ScrollView style={{ backgroundColor: theme.background }} contentContainerStyle={[styles.content, { paddingTop: insets.top + 20 }]}>
      <Text accessibilityRole="header" maxFontSizeMultiplier={1.4} style={[styles.title, { color: theme.text }]}>Settings</Text>

      <Section title="People">
        <Row symbol="person.crop.circle" title="Trusted contact" value={hasContact ? 'Added' : 'Not set'} label={`Edit emergency contact, ${hasContact ? 'added' : 'not set'}`} onPress={() => navigation.navigate('SetupContact')} />
        <Row symbol="calendar" title="Kid Track schedule" label="Edit kid schedule" onPress={() => navigation.navigate('KidSchedule')} />
      </Section>

      <Section>
        <Row symbol="applewatch" title="Apple Watch" onPress={() => navigation.navigate('Watch')} />
        {plus && <Row symbol="star" title="Plus" value={plusState?.access.state === 'active' ? 'Active' : undefined} onPress={() => navigation.navigate('Plus')} />}
      </Section>

      <Section title="Sessions" footer="Recording laws vary by state. When automatic sharing is on, the share sheet opens after you stop; nothing is sent until you choose.">
        <SwitchRow symbol="waveform" title="Record during sessions" value={recordingOn} disabled={recordingSaving} onChange={value => void handleRecordingToggle(value)} />
        <SwitchRow symbol="square.and.arrow.up" title="Open sharing after I stop" value={autoShareOn} onChange={handleAutoShareToggle} />
        <SwitchRow symbol="text.bubble" title="Calm guidance" subtitle="Checklists and words to say" value={calmGuidanceOn} onChange={handleCalmGuidanceToggle} />
      </Section>

      <Section title="Record tab" footer="Video stops if you leave the app. Audio keeps recording. Auto uses video when the camera is allowed.">
        <View style={styles.preset}>
          <Segments<PresetMode> label="Record tab mode" options={PRESETS} value={preset} onChange={mode => { setPreset(mode); void setPresetMode(mode); }} />
        </View>
      </Section>

      <Section title="Privacy" footer="Notes, session history, contacts and Apple Watch recordings are encrypted on this iPhone. Recordings made on this iPhone are protected by iOS but not by that extra encryption. SmartProBono does not upload any of them.">
        <Row symbol="lock.fill" title="Notes lock and export" onPress={() => navigation.navigate('IncidentToolkit')} />
        {Platform.OS === 'ios' && <Row symbol="externaldrive" title="Backup" onPress={() => navigation.navigate('Backup')} />}
        <Row symbol="trash" title="Delete all recordings" destructive onPress={handleDeleteRecordings} />
        <Row symbol="trash" title="Erase all app data" destructive onPress={handleEraseEverything} />
      </Section>

      <Section>
        <Row symbol="stethoscope" title="Health Check" subtitle="App and permission status" label="Open health check" onPress={() => navigation.navigate('HealthCheck')} />
      </Section>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingBottom: 40, gap: 28 },
  title: { fontSize: 34, fontWeight: '700', letterSpacing: -0.6, paddingHorizontal: 4 },
  preset: { padding: 12 },
});

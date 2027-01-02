import React, { useCallback, useRef, useState } from 'react';
import { Alert, Image, Linking, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CompositeNavigationProp, useFocusEffect } from '@react-navigation/native';
import { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { TabParamList, RootStackParamList } from '../navigation/types';
import type { LiveSessionMode } from '../types/session';
import { hasEmergencyContact } from '../storage/contactStorage';
import { hasSeenRecordingDisclosure, setRecordingDisclosureSeen } from '../storage/settingsStorage';
import { markKidSchedulePromptShown, shouldPromptKidSchedule } from '../storage/kidScheduleStorage';
import { haptics } from '../ui/haptics';
import { Row, Section } from '../ui/List';
import { Symbol, type SymbolName } from '../ui/Symbol';
import { useTheme } from '../ui/theme';

const DISCLOSURE_TEXT =
  'SmartProBono offers optional audio recording. Recording laws vary by state. Use responsibly and do not interfere with law enforcement.';
const LEARN_MORE_URL = 'https://www.aclu.org/know-your-rights/recording-police';

type Props = {
  navigation: CompositeNavigationProp<
    BottomTabNavigationProp<TabParamList, 'Home'>,
    NativeStackNavigationProp<RootStackParamList>
  >;
};

export function HomeScreen({ navigation }: Props) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { fontScale } = useWindowDimensions();
  const [contact, setContact] = useState<boolean | undefined>(undefined);
  const disclosureOpen = useRef(false);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      let hasContact = false;
      const showDisclosure = () => {
        disclosureOpen.current = true;
        Alert.alert('Recording disclosure', DISCLOSURE_TEXT, [
          { text: 'Learn more', onPress: () => { void Linking.openURL(LEARN_MORE_URL).catch(() => {}); showDisclosure(); } },
          { text: 'I understand', isPreferred: true, onPress: () => { disclosureOpen.current = false; void setRecordingDisclosureSeen(); } },
        ]);
      };
      const promptForSchedule = async () => {
        if (!active || !hasContact || disclosureOpen.current) return;
        try {
          if (!(await shouldPromptKidSchedule())) return;
          await markKidSchedulePromptShown();
          if (active) navigation.navigate('StartSession', { mode: 'kid_track', scheduled: true });
        } catch { /* Checked again on the next tick. */ }
      };
      void (async () => {
        const saved = await hasEmergencyContact();
        if (!active) return;
        hasContact = saved;
        setContact(saved);
        if (!disclosureOpen.current && !(await hasSeenRecordingDisclosure()) && active) showDisclosure();
        await promptForSchedule();
      })();
      const timer = setInterval(() => void promptForSchedule(), 15_000);
      return () => { active = false; clearInterval(timer); };
    }, [navigation])
  );

  const start = (mode: LiveSessionMode) => {
    haptics.press();
    // Until the check finishes, start the session rather than send someone in a hurry to a form.
    if (contact === false) navigation.navigate('SetupContact');
    else navigation.navigate('StartSession', { mode });
  };
  const tile = (mode: LiveSessionMode, title: string, detail: string, symbol: SymbolName) => (
    <Pressable accessibilityRole="button" accessibilityLabel={`${title}. ${detail}`} onPress={() => start(mode)}
      style={({ pressed }) => [styles.tile, { backgroundColor: pressed ? theme.fill : theme.surface }]}>
      <Symbol name={symbol} size={26} color={theme.primaryAccent} />
      <View style={styles.tileText}>
        <Text style={[styles.tileTitle, { color: theme.text }]}>{title}</Text>
        <Text style={[styles.tileDetail, { color: theme.textMuted }]}>{detail}</Text>
      </View>
    </Pressable>
  );

  return (
    <ScrollView style={{ backgroundColor: theme.background }}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 20 }]}>
      <View style={styles.titleRow}>
        <Text accessibilityRole="header" maxFontSizeMultiplier={1.4} style={[styles.title, { color: theme.text }]}>How can we help?</Text>
        <Image source={require('../../assets/mark.png')} style={styles.mark} resizeMode="contain" accessible={false} />
      </View>

      <View style={styles.sessions}>
        <Pressable accessibilityRole="button" accessibilityLabel="Safety Mode. Prepare your location for a trusted contact and time the session."
          onPress={() => start('safety')} style={({ pressed }) => [styles.hero, { backgroundColor: theme.hero }, pressed && styles.pressed]}>
          <Symbol name="shield.lefthalf.filled" size={38} color={theme.heroAccent} />
          <View style={styles.heroText}>
            <Text style={[styles.heroTitle, { color: theme.onHero }]}>Safety Mode</Text>
            <Text style={[styles.heroDetail, { color: theme.onHeroMuted }]}>Prepare your location for a trusted contact and time the session.</Text>
          </View>
        </Pressable>
        <View style={[styles.tiles, fontScale > 1.3 && styles.stacked]}>
          {tile('travel', 'Travel Mode', 'Save your route', 'car.fill')}
          {tile('kid_track', 'Kid Track', 'Save a family trip', 'figure.and.child.holdinghands')}
        </View>
        {contact === false && (
          <Section footer="Sessions need a trusted contact. You can write notes and review documents without one.">
            <Row symbol="person.crop.circle.badge.plus" title="Add a trusted contact" onPress={() => navigation.navigate('SetupContact')} />
          </Section>
        )}
      </View>

      <Section title="Document">
        <Row symbol="square.and.pencil" title="Incident notes" subtitle="Guided notes, reports and practice" label="Incident toolkit, guided notes and practice" onPress={() => navigation.navigate('IncidentToolkit')} />
        <Row symbol="doc.text.viewfinder" title="Document review" subtitle="Scan or paste a notice or letter" onPress={() => navigation.navigate('DocumentReview')} />
      </Section>

      <Section title="Family">
        <Row symbol="person.2" title="Contacts and schedule" subtitle="Trusted contacts and Kid Track reminders" label="Family and Kid Track, contacts and schedule" onPress={() => navigation.navigate('FamilyHub')} />
      </Section>

      <Text style={[styles.note, { color: theme.textMuted }]}>SmartProBono does not contact emergency services. In an emergency, call 911 or your local emergency number.</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingBottom: 32, gap: 28 },
  title: { fontSize: 34, fontWeight: '700', letterSpacing: -0.6, flexShrink: 1 },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingHorizontal: 4 },
  mark: { width: 48, height: 39 },
  sessions: { gap: 12, marginTop: -8 },
  hero: { borderRadius: 22, borderCurve: 'continuous', padding: 20, gap: 28 },
  pressed: { opacity: 0.85 },
  heroText: { gap: 4 },
  heroTitle: { fontSize: 26, fontWeight: '700', letterSpacing: -0.4 },
  heroDetail: { fontSize: 16, lineHeight: 22 },
  tiles: { flexDirection: 'row', gap: 12 },
  stacked: { flexDirection: 'column' },
  tile: { flex: 1, borderRadius: 18, borderCurve: 'continuous', padding: 16, gap: 16 },
  tileText: { gap: 2 },
  tileTitle: { fontSize: 17, fontWeight: '600', letterSpacing: -0.2 },
  tileDetail: { fontSize: 14, lineHeight: 19 },
  note: { fontSize: 13, lineHeight: 18, paddingHorizontal: 4 },
});

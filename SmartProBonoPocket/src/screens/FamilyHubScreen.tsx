import React, { useCallback, useState } from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../navigation/types';
import { getEmergencyContact, getAdditionalContacts } from '../storage/contactStorage';
import { getKidSchedule, type KidSchedule } from '../storage/kidScheduleStorage';
import { getSafetyEvents } from '../storage/eventStorage';
import { retryAsync } from '../utils/retry';
import { Row, Section } from '../ui/List';
import { useTheme } from '../ui/theme';

type Props = {
  navigation: NativeStackNavigationProp<RootStackParamList, 'FamilyHub'>;
};

const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function formatScheduleSummary(s: KidSchedule): string {
  if (!s.enabled) return 'No schedule set';
  if (s.weekDays.length === 0) return 'Schedule incomplete';
  const days = s.weekDays.map((d) => DAY_SHORT[d] ?? '?').join(', ');
  const h12 = s.hour % 12 || 12;
  const ampm = s.hour < 12 ? 'AM' : 'PM';
  const mm = s.minute.toString().padStart(2, '0');
  return `${h12}:${mm} ${ampm} · ${days}`;
}

function formatEventTime(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleDateString() + ' at ' + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return iso;
  }
}

export function FamilyHubScreen({ navigation }: Props) {
  const theme = useTheme();

  const [scheduleLine, setScheduleLine] = useState('—');
  const [trustedLine, setTrustedLine] = useState('—');
  const [lastKidLine, setLastKidLine] = useState('—');

  const refresh = useCallback(async () => {
    try {
      const [schedule, primary, additional, events] = await retryAsync(() =>
        Promise.all([
          getKidSchedule(),
          getEmergencyContact(),
          getAdditionalContacts(),
          getSafetyEvents(),
        ]),
      );

      setScheduleLine(formatScheduleSummary(schedule));

      const n = (primary?.phone?.trim() ? 1 : 0) + additional.length;
      setTrustedLine(n === 0 ? 'None set' : n === 1 ? '1 contact' : `${n} contacts`);

      const kid = events.find((e) => e.scenario === 'kid_track');
      setLastKidLine(kid ? formatEventTime(kid.timestamp) : 'No Kid Track sessions yet');
    } catch {
      // Storage read failed; keep placeholder dashes
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh])
  );

  return (
    <ScrollView style={{ backgroundColor: theme.background }} contentContainerStyle={styles.content}>
      <Section title="Trusted contacts" footer="Sessions prepare a message to these people. You choose whether to send it.">
        <Row symbol="person.2" title="Trusted contacts" value={trustedLine} onPress={() => navigation.navigate('SetupContact')} />
      </Section>
      <Section title="Kid Track" footer="Reminders appear only while the app is open.">
        <Row symbol="calendar" title="Schedule" subtitle={scheduleLine} label={`Kid Track schedule, ${scheduleLine}`} onPress={() => navigation.navigate('KidSchedule')} />
        <Row symbol="clock" title="Last session" subtitle={lastKidLine} />
      </Section>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 40, gap: 28 },
});

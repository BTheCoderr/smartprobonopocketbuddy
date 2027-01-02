import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Linking, ScrollView, StyleSheet, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Button } from '../components/Button';
import { PLUS_BENEFITS, PRIVACY_URL, TERMS_URL, isPreview, plus, usePlus } from '../features/plus';
import { describeAccess, explain, type PlanId } from '../features/plus/plus';
import { Row, Section } from '../ui/List';
import { useTheme } from '../ui/theme';

const date = (iso: string) => new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });

export function PlusScreen() {
  const theme = useTheme();
  const state = usePlus();
  const [chosen, setChosen] = useState<PlanId | null>(null);
  useFocusEffect(useCallback(() => { void plus?.refresh(); void plus?.load(); }, []));
  if (!plus || !state) return null;

  const { access, plans, loading, busy } = state;
  const plan = plans.find(p => p.id === chosen) ?? plans[0];
  const run = async (action: 'purchase' | 'restore') => {
    if (action === 'purchase' && !plan) return;
    const result = explain(action === 'purchase' ? await plus!.purchase(plan.id) : await plus!.restore(), action);
    if (result) Alert.alert(result.title, result.message);
  };
  const open = (url: string) => void Linking.openURL(url).catch(() => Alert.alert('Could not open the page', url));
  const manage = async () => {
    try { await plus!.manage(); } catch { Alert.alert('Could not open subscriptions', 'Open Settings, tap your name, then tap Subscriptions.'); }
    void plus!.refresh();
  };

  return (
    <ScrollView style={{ backgroundColor: theme.background }} contentContainerStyle={styles.content}>
      {isPreview && <Section><Row symbol="exclamationmark.triangle" title="Preview" subtitle="Sample plans and prices. Nothing can be bought in this build." /></Section>}

      {access.state === 'active' && (
        <Section title="Your plan">
          <Row symbol="checkmark.circle.fill" title={access.plan} subtitle={describeAccess(access, date)} />
          <Row symbol="calendar" title="Manage subscription" onPress={() => void manage()} />
        </Section>
      )}

      <Section title="What Plus includes" footer="Safety tools, trusted contacts, notes, sharing, backup and Apple Watch are free, with or without Plus. If Plus ends, your extra sessions stay until new ones replace them.">
        {PLUS_BENEFITS.map(benefit => <Row key={benefit} symbol="checkmark" title={benefit} />)}
      </Section>

      {access.state !== 'active' && (plan ? (
        <View style={styles.block}>
          <Section title="Plans" footer={`${plan.price} per ${plan.per}, charged to your Apple Account. Renews automatically until you cancel. Cancel in your Apple Account settings at least 24 hours before it renews.`}>
            {plans.map(p => <Row key={p.id} title={p.title} value={`${p.price} per ${p.per}`} selected={p.id === plan.id} disabled={busy !== null} onPress={() => setChosen(p.id)} />)}
          </Section>
          <Button title={`Subscribe for ${plan.price} per ${plan.per}`} onPress={() => void run('purchase')} loading={busy !== null && busy !== 'restore'} disabled={busy !== null} />
        </View>
      ) : loading === 'failed' || loading === 'missing' ? (
        <Section title="Plans" footer="Everything else in the app still works.">
          <Row title="Plans are not available" subtitle={loading === 'failed' ? 'The App Store could not be reached.' : 'The App Store has no Plus plans to show right now.'} />
          <Row symbol="arrow.clockwise" title="Try again" chevron={false} onPress={() => void plus!.load()} />
        </Section>
      ) : <ActivityIndicator accessibilityLabel="Loading plans" color={theme.textMuted} />)}

      <Section>
        <Row symbol="arrow.clockwise" title="Restore purchases" chevron={false} busy={busy === 'restore'} disabled={busy !== null} onPress={() => void run('restore')} />
        <Row symbol="hand.raised" title="Privacy policy" onPress={() => open(PRIVACY_URL)} />
        <Row symbol="doc" title="Terms" onPress={() => open(TERMS_URL)} />
      </Section>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 48, gap: 28 },
  block: { gap: 14 },
});

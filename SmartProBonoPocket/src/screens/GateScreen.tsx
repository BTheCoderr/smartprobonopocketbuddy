import React, { useEffect, useState } from 'react';
import { View, ActivityIndicator, StyleSheet, useColorScheme, Image } from 'react-native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../navigation/types';
import { hasCompletedOnboarding } from '../storage/settingsStorage';
import { discardStalePersistedSession } from '../services/liveSessionRuntime';
import { retryAsync } from '../utils/retry';
import { checkPrivateData } from '../storage/privateData';

type Props = {
  navigation: NativeStackNavigationProp<RootStackParamList, 'Gate'>;
};

export function GateScreen({ navigation }: Props) {
  const dark = useColorScheme() === 'dark';

  useEffect(() => {
    let mounted = true;
    const run = async () => {
      try {
        await discardStalePersistedSession();
      } catch {
        // Stale session cleanup failed; safe to continue
      }
      try {
        const done = await retryAsync(() => hasCompletedOnboarding());
        if (!mounted) return;
        if (done) {
          navigation.reset({ index: 0, routes: [{ name: 'Main' }] });
        } else {
          navigation.replace('Onboarding');
        }
      } catch {
        if (mounted) {
          navigation.replace('Onboarding');
        }
      }
    };
    // Runs beside navigation, never before it: a storage problem must not delay access to the app.
    void run().then(checkPrivateData);
    return () => {
      mounted = false;
    };
  }, [navigation]);

  // Same color and mark as the launch screen, so opening the app does not flash.
  return (
    <View style={[styles.container, { backgroundColor: dark ? '#071B22' : '#8FE9DA' }]}>
      <Image source={require('../../assets/splash-icon.png')} style={styles.mark} resizeMode="contain" accessibilityLabel="SmartProBono" />
      <ActivityIndicator color={dark ? '#FFFFFF' : '#12324A'} style={styles.spinner} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  mark: { width: '100%', aspectRatio: 1 },
  spinner: { position: 'absolute', bottom: 80 },
});

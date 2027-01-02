import React from 'react';
import { NavigationContainer, DefaultTheme, DarkTheme } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useColorScheme } from 'react-native';
import { StartSessionScreen } from '../screens/StartSessionScreen';
import { RecordDetailScreen } from '../screens/RecordDetailScreen';
import { RootStackParamList } from './types';
import { TabNavigator } from './TabNavigator';
import { GateScreen } from '../screens/GateScreen';
import { OnboardingScreen } from '../screens/OnboardingScreen';
import { SetupContactScreen } from '../screens/SetupContactScreen';
import { KidScheduleScreen } from '../screens/KidScheduleScreen';
import { FamilyHubScreen } from '../screens/FamilyHubScreen';
import { ActiveScreen } from '../screens/ActiveScreen';
import { DocumentReviewScreen } from '../screens/DocumentReviewScreen';
import { IncidentToolkitScreen } from '../screens/IncidentToolkitScreen';
import { WatchScreen } from '../screens/WatchScreen';
import { BackupScreen } from '../screens/BackupScreen';
import { PlusScreen } from '../screens/PlusScreen';
import { plus } from '../features/plus';
import { HealthCheckScreen } from '../screens/HealthCheckScreen';
import { colors } from '../theme/colors';

const Stack = createNativeStackNavigator<RootStackParamList>();

export function RootNavigator() {
  const colorScheme = useColorScheme();
  const theme = colorScheme === 'dark' ? colors.dark : colors.light;

  const navTheme = {
    ...(colorScheme === 'dark' ? DarkTheme : DefaultTheme),
    colors: {
      ...(colorScheme === 'dark' ? DarkTheme : DefaultTheme).colors,
      primary: theme.primary,
      background: theme.background,
      card: theme.background,
      text: theme.text,
      border: theme.border,
      notification: theme.primary,
    },
  };

  return (
    <NavigationContainer theme={navTheme}>
      <Stack.Navigator
        initialRouteName="Gate"
        screenOptions={{
          headerStyle: { backgroundColor: theme.background },
          headerTintColor: theme.primaryAccent,
          headerTitleStyle: { color: theme.text },
          headerShadowVisible: false,
          contentStyle: { backgroundColor: theme.background },
          headerBackTitle: 'Back',
        }}
      >
        <Stack.Screen
          name="Gate"
          component={GateScreen}
          options={{ headerShown: false }}
        />
        <Stack.Screen
          name="Onboarding"
          component={OnboardingScreen}
          options={{ headerShown: false }}
        />
        <Stack.Screen
          name="Main"
          component={TabNavigator}
          options={{ headerShown: false }}
        />
        <Stack.Screen
          name="FamilyHub"
          component={FamilyHubScreen}
          options={{ title: 'Family' }}
        />
        <Stack.Screen
          name="SetupContact"
          component={SetupContactScreen}
          options={{ title: 'Emergency Contact' }}
        />
        <Stack.Screen
          name="KidSchedule"
          component={KidScheduleScreen}
          options={{ title: 'Kid schedule' }}
        />
        <Stack.Screen
          name="Active"
          component={ActiveScreen}
          options={({ route }) => ({
            title: { safety: 'Safety Mode', travel: 'Travel Mode', kid_track: 'Kid Track' }[route.params?.sessionMode ?? 'safety'],
            headerBackVisible: false,
            // Leaving this screen discards the session, so a stray swipe must not do it.
            gestureEnabled: false,
          })}
        />
        <Stack.Screen
          name="StartSession"
          component={StartSessionScreen}
          options={{ presentation: 'formSheet', headerShown: false, sheetAllowedDetents: 'fitToContents', sheetGrabberVisible: true, contentStyle: { backgroundColor: theme.surface } }}
        />
        <Stack.Screen
          name="RecordDetail"
          component={RecordDetailScreen}
          options={{ title: 'Record' }}
        />
        <Stack.Screen
          name="IncidentToolkit"
          component={IncidentToolkitScreen}
          options={{ title: 'Incident toolkit' }}
        />
        <Stack.Screen
          name="DocumentReview"
          component={DocumentReviewScreen}
          options={{ title: 'Document review' }}
        />
        <Stack.Screen
          name="Watch"
          component={WatchScreen}
          options={{ title: 'Apple Watch' }}
        />
        <Stack.Screen
          name="Backup"
          component={BackupScreen}
          options={{ title: 'Backup' }}
        />
        {plus && <Stack.Screen
          name="Plus"
          component={PlusScreen}
          options={{ title: 'Plus' }}
        />}
        <Stack.Screen
          name="HealthCheck"
          component={HealthCheckScreen}
          options={{ title: 'Health Check' }}
        />
      </Stack.Navigator>
    </NavigationContainer>
  );
}

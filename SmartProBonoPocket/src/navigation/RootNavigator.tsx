import React from 'react';
import { NavigationContainer, DefaultTheme, DarkTheme } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useColorScheme } from 'react-native';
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
      card: theme.surface,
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
          headerStyle: { backgroundColor: theme.surface },
          headerTintColor: theme.text,
          headerShadowVisible: false,
          contentStyle: { backgroundColor: theme.background },
          headerBackTitle: 'Back',
          headerLargeTitle: false,
          animation: 'slide_from_right',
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
          options={{ title: 'Safety Mode', headerBackVisible: false }}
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
        <Stack.Screen
          name="HealthCheck"
          component={HealthCheckScreen}
          options={{ title: 'Health Check' }}
        />
      </Stack.Navigator>
    </NavigationContainer>
  );
}

import React from 'react';
import { StyleSheet } from 'react-native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { HomeScreen } from '../screens/HomeScreen';
import { RecordingScreen } from '../screens/RecordingScreen';
import { HistoryScreen } from '../screens/HistoryScreen';
import { SettingsScreen } from '../screens/SettingsScreen';
import { Symbol, type SymbolName } from '../ui/Symbol';
import { useTheme } from '../ui/theme';
import { TabParamList } from './types';

const Tab = createBottomTabNavigator<TabParamList>();
const icon = (name: SymbolName, selected: SymbolName) => ({ focused, color }: { focused: boolean; color: string }) => (
  <Symbol name={focused ? selected : name} size={25} color={color} />
);

export function TabNavigator() {
  const theme = useTheme();
  return (
    <Tab.Navigator
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: theme.primaryAccent,
        tabBarInactiveTintColor: theme.textMuted,
        tabBarStyle: { backgroundColor: theme.surface, borderTopColor: theme.border, borderTopWidth: StyleSheet.hairlineWidth },
        tabBarLabelStyle: { fontSize: 11, fontWeight: '500' },
      }}
    >
      <Tab.Screen name="Home" component={HomeScreen} options={{ tabBarIcon: icon('house', 'house.fill') }} />
      <Tab.Screen name="Record" component={RecordingScreen} initialParams={{}} options={{ tabBarIcon: icon('mic', 'mic.fill') }} />
      <Tab.Screen name="History" component={HistoryScreen} options={{ tabBarLabel: 'Timeline', tabBarIcon: icon('clock', 'clock.fill') }} />
      <Tab.Screen name="Settings" component={SettingsScreen} options={{ tabBarIcon: icon('gearshape', 'gearshape.fill') }} />
    </Tab.Navigator>
  );
}

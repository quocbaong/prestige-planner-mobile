/**
 * Tabs Layout Navigator (Milestone 1 Foundation)
 * Provides authenticated Attendee screen container guarded by AuthContext state.
 * Automatically redirects unauthenticated users or expired sessions back to /(auth)/login.
 */

import React from 'react';
import { StyleSheet, View, ActivityIndicator } from 'react-native';
import { Stack, Redirect } from 'expo-router';
import { useAuth } from '../../src/features/auth/useAuth';

export default function TabsLayout() {
  const { isAuthenticated, isLoading } = useAuth();

  // Wait for session bootstrap (token & cached profile)
  if (isLoading) {
    return (
      <View style={styles.centerContainer}>
        <ActivityIndicator size="large" color="#4F46E5" />
      </View>
    );
  }

  // Auth Guard: If not authenticated (or session expired), bounce immediately to login
  if (!isAuthenticated) {
    return <Redirect href="/(auth)/login" />;
  }

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: '#0F172A' },
      }}
    >
      <Stack.Screen name="index" />
    </Stack>
  );
}

const styles = StyleSheet.create({
  centerContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#0F172A',
  },
});

/**
 * Organizer Stack Navigator
 * Restricts access strictly to authenticated ORGANIZER accounts.
 */

import React from 'react';
import { StyleSheet, View, ActivityIndicator } from 'react-native';
import { Stack, Redirect, type Href } from 'expo-router';
import { useAuth } from '../../src/features/auth/useAuth';
import { getHomeRouteForRole } from '../../src/features/auth/roleRoute';

export default function OrganizerLayout() {
  const { isAuthenticated, isLoading, user } = useAuth();

  if (isLoading) {
    return (
      <View style={styles.centerContainer}>
        <ActivityIndicator size="large" color="#4F46E5" />
      </View>
    );
  }

  if (!isAuthenticated) {
    return <Redirect href="/(auth)/login" />;
  }

  if (user?.role !== 'ORGANIZER') {
    return <Redirect href={getHomeRouteForRole(user?.role) as Href} />;
  }

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="index" />
    </Stack>
  );
}

const styles = StyleSheet.create({
  centerContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F8FAFC',
  },
});

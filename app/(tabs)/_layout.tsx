/**
 * Bottom Tabs Navigator (Milestone 2 Architecture)
 * Configures 4 core Attendee tabs:
 * 1. Khám phá (Discovery Feed)
 * 2. Vé của tôi (My Tickets)
 * 3. Yêu thích (Saved Events)
 * 4. Tài khoản (Profile & Settings)
 * Guarded by AuthContext state.
 */

import React from 'react';
import { StyleSheet, View, ActivityIndicator } from 'react-native';
import { Tabs, Redirect, type Href } from 'expo-router';
import { Compass, Ticket, Heart, User } from 'lucide-react-native';
import { useAuth } from '../../src/features/auth/useAuth';
import { getHomeRouteForRole } from '../../src/features/auth/roleRoute';

export default function TabsLayout() {
  const { isAuthenticated, isLoading, user } = useAuth();

  // Wait for session bootstrap
  if (isLoading) {
    return (
      <View style={styles.centerContainer}>
        <ActivityIndicator size="large" color="#6366F1" />
      </View>
    );
  }

  // Auth Guard: Redirect unauthenticated sessions back to login
  if (!isAuthenticated) {
    return <Redirect href="/(auth)/login" />;
  }

  // Role Guard: Redirect non-ATTENDEE users away from attendee tabs
  if (user?.role !== 'ATTENDEE') {
    return <Redirect href={getHomeRouteForRole(user?.role) as Href} />;
  }

  return (
    <Tabs
      backBehavior="history"
      screenOptions={{
        headerShown: false,
        tabBarStyle: styles.tabBar,
        tabBarActiveTintColor: '#4F46E5',
        tabBarInactiveTintColor: '#64748B',
        tabBarLabelStyle: styles.tabBarLabel,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Khám phá',
          tabBarIcon: ({ color, size }) => <Compass color={color} size={size ?? 22} />,
        }}
      />
      <Tabs.Screen
        name="tickets"
        options={{
          title: 'Vé của tôi',
          tabBarIcon: ({ color, size }) => <Ticket color={color} size={size ?? 22} />,
        }}
      />
      <Tabs.Screen
        name="favorites"
        options={{
          title: 'Yêu thích',
          tabBarIcon: ({ color, size }) => <Heart color={color} size={size ?? 22} />,
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: 'Tài khoản',
          tabBarIcon: ({ color, size }) => <User color={color} size={size ?? 22} />,
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  centerContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F8FAFC',
  },
  tabBar: {
    backgroundColor: '#FFFFFF',
    borderTopColor: '#E2E8F0',
    borderTopWidth: 1,
    height: 64,
    paddingBottom: 10,
    paddingTop: 8,
  },
  tabBarLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
});

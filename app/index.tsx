/**
 * Root Application Entry Screen
 * Evaluates session authentication state and routes users dynamically:
 * - Authenticated ORGANIZER -> /(organizer)
 * - Authenticated ATTENDEE -> /(tabs)
 * - Guests / unauthenticated users -> /(auth)/login
 */

import React from 'react';
import { Redirect, type Href } from 'expo-router';
import { useAuth } from '../src/features/auth/useAuth';
import { getHomeRouteForRole } from '../src/features/auth/roleRoute';

export default function IndexScreen() {
  const { isAuthenticated, isLoading, user } = useAuth();

  if (isLoading) {
    return null;
  }

  if (!isAuthenticated) {
    return <Redirect href="/(auth)/login" />;
  }

  return <Redirect href={getHomeRouteForRole(user?.role) as Href} />;
}

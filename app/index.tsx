/**
 * Root Application Entry Screen
 * Evaluates session authentication state and routes users dynamically:
 * - Authenticated users -> /(tabs)
 * - Guests / unauthenticated users -> /(auth)/login
 */

import React from 'react';
import { Redirect } from 'expo-router';
import { useAuth } from '../src/features/auth/useAuth';

export default function IndexScreen() {
  const { isAuthenticated, isLoading } = useAuth();

  if (isLoading) {
    return null;
  }

  return <Redirect href={isAuthenticated ? '/(tabs)' : '/(auth)/login'} />;
}

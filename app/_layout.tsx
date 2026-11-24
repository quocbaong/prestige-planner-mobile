import React, { useEffect } from 'react';
import { Stack, useRouter, useSegments, type Href } from 'expo-router';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider, useAuth } from '../src/features/auth/AuthContext';
import { decideRedirect } from '../src/features/auth/roleRoute';

function RootNavigator() {
  const { user, isLoading } = useAuth();
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    if (isLoading) {
      return;
    }

    const target = decideRedirect(user?.role ?? null, segments);
    if (target) {
      router.replace(target as Href);
    }
  }, [isLoading, user?.role, segments, router]);

  return <Stack screenOptions={{ headerShown: false, animation: 'none' }} />;
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <RootNavigator />
      </AuthProvider>
    </SafeAreaProvider>
  );
}

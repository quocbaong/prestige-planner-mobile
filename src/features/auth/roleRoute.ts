/**
 * Pure Role-Based Route Decision Helpers
 * Determines home routes and cross-role redirect targets from user role and Expo Router segments.
 */

export type AppRoute = '/(organizer)' | '/(tabs)' | '/(auth)/login';

/**
 * Returns the default home route for an authenticated role, or login for unsupported/missing roles.
 */
export function getHomeRouteForRole(role?: string | null): AppRoute {
  if (role === 'ORGANIZER') {
    return '/(organizer)';
  }
  if (role === 'ATTENDEE') {
    return '/(tabs)';
  }
  return '/(auth)/login';
}

/**
 * Decides whether the current route segments require a role-based redirect.
 * Returns null when the user is allowed on the current route.
 */
export function decideRedirect(
  role: string | null | undefined,
  segments: readonly string[]
): AppRoute | null {
  const firstSegment = segments[0];

  if (role === 'ORGANIZER') {
    if (firstSegment !== '(organizer)' && firstSegment !== '(auth)') {
      return '/(organizer)';
    }
    return null;
  }

  if (role === 'ATTENDEE') {
    if (firstSegment === '(organizer)') {
      return '/(tabs)';
    }
    return null;
  }

  if (firstSegment === '(organizer)') {
    return '/(auth)/login';
  }

  return null;
}

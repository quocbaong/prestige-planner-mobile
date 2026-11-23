/**
 * Expo Router Native Intent Handler
 *
 * Prevents Expo Router from navigating to an "Unmatched Route" screen when
 * Google OAuth redirects back to the app via `prestigeplanner://oauthredirect`
 * or `vn.prestigeplanner.mobile:/oauthredirect`. Returning `null` for non-initial
 * OAuth callbacks keeps LoginScreen / RegisterScreen mounted so expo-auth-session
 * can exchange the authorization code for tokens seamlessly.
 */

export function redirectSystemPath({
  path,
  initial,
}: {
  path: string;
  initial: boolean;
}): string | null {
  if (path && path.includes('oauthredirect')) {
    return initial ? '/' : null;
  }
  return path;
}


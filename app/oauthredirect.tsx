/**
 * Fallback route for OAuth redirect URI (`/oauthredirect`).
 * Prevents Expo Router from rendering an Unmatched Route screen if this path is
 * ever resolved directly (for example, on web or after a cold-start redirect).
 */

import * as WebBrowser from 'expo-web-browser';

WebBrowser.maybeCompleteAuthSession();

export default function OAuthRedirectScreen() {
  return null;
}


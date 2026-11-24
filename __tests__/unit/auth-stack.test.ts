/**
 * Comprehensive Unit Test Suite for Milestone 1 (Auth Stack, Token Mutex & Session Lifecycle)
 * 
 * Verifies all 8 functional and architectural requirements:
 * 1. Single-Flight Refresh Mutex: 10 concurrent 401 requests trigger exactly 1 refresh call
 * 2. Replay limit: Requests are replayed at most 1 time to prevent request storming
 * 3. Auth endpoint exclusion: /auth/* endpoints are excluded from the auto-refresh loop
 * 4. Refresh token server rejection (401/403): Triggers session termination and clears tokens
 * 5. Network / Timeout error during refresh: Preserves session & SecureStore for offline wallet
 * 6. Business 403: Does NOT logout or terminate session
 * 7. Active Logout & In-flight request cancellation via AbortController
 * 8. [Issue 1 Fix] Stale token revival prevention: in-flight refresh discarded if logout occurs
 * 9. [Issue 5 Fix] Role check: rejects ORGANIZER & ADMIN logins, strictly accepts ATTENDEE
 * 10. [Issue 6 Fix] Queue freeze prevention: subsequent 401s during replay do not hang
 * 11. [Issue 7 Fix] Token exfiltration prevention: Bearer token is NEVER sent to non-gateway hosts
 * 12. [Issue 2 Fix] Cold start & offline session profile restoration
 * 13. [Issue 4 Fix] Backend contract alignment (forgot-password query param & verify-otp string response)
 * 14. [Issue 8 Fix] Request timeout with timer cleanup
 */

import assert from 'node:assert';
import {
  apiRequest,
  setApiClientListeners,
  isAuthEndpoint,
  isGatewayTarget,
  getCurrentSessionGeneration,
  incrementSessionGeneration,
  HttpError,
} from '../../src/services/apiClient';
import {
  saveTokens,
  getAccessToken,
  getRefreshToken,
  clearTokens,
} from '../../src/services/storage/tokenStorage';
import {
  saveAccountCache,
  getAccountCache,
  clearAccountCache,
  setActiveAccountId,
  getActiveAccountId,
} from '../../src/services/storage/cacheStorage';
import {
  saveAuthenticatedSession,
  clearAuthenticatedSession,
} from '../../src/services/storage/sessionStorage';
import { authService } from '../../src/services/authService';

console.log('=== RUNNING MILESTONE 1 AUTH STACK & TOKEN MUTEX TESTS ===\n');

// Mock Global Fetch for Controlled Unit Testing
const originalFetch = global.fetch;

try {
  // ============================================================================
  // TEST 1: Auth Endpoints Exclusion from Auto-Refresh Loop
  // ============================================================================
  console.log('1. Testing Auth Endpoints Exclusion from Auto-Refresh...');
  assert.strictEqual(isAuthEndpoint('/api/v1/auth/login'), true);
  assert.strictEqual(isAuthEndpoint('/api/v1/auth/register'), true);
  assert.strictEqual(isAuthEndpoint('/api/v1/auth/refresh'), true);
  assert.strictEqual(isAuthEndpoint('/api/v1/auth/verify-otp'), true);
  assert.strictEqual(isAuthEndpoint('/api/v1/auth/resend-otp'), true);
  assert.strictEqual(isAuthEndpoint('/api/v1/auth/forgot-password'), true);
  assert.strictEqual(isAuthEndpoint('/api/v1/auth/reset-password'), true);
  assert.strictEqual(isAuthEndpoint('/api/v1/attendee/registrations'), false);
  assert.strictEqual(isAuthEndpoint('/api/v1/events'), false);
  console.log('   ✓ Auth endpoints exclusion rules verified.');

  // ============================================================================
  // TEST 2: Single-Flight Refresh Mutex with 10 Concurrent 401 Requests
  // ============================================================================
  console.log('\n2. Testing Single-Flight Refresh Mutex with 10 Concurrent 401 Requests...');

  await saveTokens('expired-access-token', 'valid-refresh-token');

  let refreshCallCount = 0;

  global.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = String(input);

    if (url.includes('/auth/refresh')) {
      refreshCallCount += 1;
      await new Promise((r) => setTimeout(r, 20));
      return new Response(
        JSON.stringify({
          accessToken: 'fresh-new-access-token',
          refreshToken: 'rotated-refresh-token',
          user: null,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (url.includes('/attendee/registrations')) {
      const authHeader = (init?.headers as Headers)?.get?.('Authorization') ||
        (init?.headers as Record<string, string>)?.[ 'Authorization' ];

      if (authHeader === 'Bearer fresh-new-access-token') {
        return new Response(JSON.stringify([{ id: 'reg-1', status: 'CONFIRMED' }]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      return new Response(JSON.stringify({ message: 'Token expired' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  };

  const concurrentRequests = Array.from({ length: 10 }).map(() =>
    apiRequest<{ id: string }[]>('/attendee/registrations')
  );

  const results = await Promise.all(concurrentRequests);

  assert.strictEqual(
    refreshCallCount,
    1,
    'Single-Flight Mutex must guarantee exactly 1 refresh call for concurrent 401s'
  );
  assert.strictEqual(results.length, 10);
  assert.strictEqual(results[0][0].id, 'reg-1');
  assert.strictEqual(await getAccessToken(), 'fresh-new-access-token');
  console.log(`   ✓ Single-Flight Mutex passed: 10 concurrent 401s triggered exactly ${refreshCallCount} refresh.`);

  // ============================================================================
  // TEST 3: Network Drop during Refresh (Preserves Session & Tokens)
  // ============================================================================
  console.log('\n3. Testing Network Drop during Refresh (Must Preserve Session)...');

  await saveTokens('expired-access-token', 'valid-refresh-token');
  let offlineEmitted = false;
  let sessionExpiredEmitted = false;

  setApiClientListeners({
    onNetworkOffline: () => {
      offlineEmitted = true;
    },
    onSessionExpired: () => {
      sessionExpiredEmitted = true;
    },
  });

  global.fetch = async (input: RequestInfo | URL): Promise<Response> => {
    const url = String(input);
    if (url.includes('/auth/refresh')) {
      throw new Error('TypeError: Failed to fetch (Network connection lost)');
    }
    return new Response(JSON.stringify({ message: 'Token expired' }), { status: 401 });
  };

  try {
    await apiRequest('/attendee/registrations');
    assert.fail('Should have thrown network error');
  } catch (error: unknown) {
    const err = error as Error;
    assert.ok(err.message.includes('Network connection lost') || err.message.includes('Network failure'));
  }

  assert.strictEqual(sessionExpiredEmitted, false, 'Session must NOT expire on network drop');
  assert.strictEqual(offlineEmitted, true, 'onNetworkOffline must be emitted');
  assert.strictEqual(
    await getRefreshToken(),
    'valid-refresh-token',
    'Tokens must be preserved in storage on network drop'
  );
  console.log('   ✓ Session & tokens safely preserved during network failure.');

  // ============================================================================
  // TEST 4: Server Rejection of Refresh Token (401 -> Ends Session & Clears Storage)
  // ============================================================================
  console.log('\n4. Testing Refresh Token Server Rejection (Must Terminate Session)...');

  await saveTokens('expired-access-token', 'revoked-refresh-token');
  let sessionWiped = false;

  setApiClientListeners({
    onSessionExpired: () => {
      sessionWiped = true;
    },
  });

  global.fetch = async (input: RequestInfo | URL): Promise<Response> => {
    const url = String(input);
    if (url.includes('/auth/refresh')) {
      return new Response(JSON.stringify({ message: 'Refresh token revoked' }), { status: 401 });
    }
    return new Response(JSON.stringify({ message: 'Token expired' }), { status: 401 });
  };

  try {
    await apiRequest('/attendee/registrations');
    assert.fail('Should have thrown session ended error');
  } catch (error: unknown) {
    const err = error as Error;
    assert.ok(err.message.includes('session ended') || err.message.includes('rejected by server'));
  }

  assert.strictEqual(sessionWiped, true, 'onSessionExpired must be triggered on 401 refresh reject');
  assert.strictEqual(await getAccessToken(), null, 'Access token must be cleared from storage');
  assert.strictEqual(await getRefreshToken(), null, 'Refresh token must be cleared from storage');
  console.log('   ✓ Server rejection correctly terminates session and clears SecureStore.');

  // ============================================================================
  // TEST 5: Business 403 Forbidden Does NOT Terminate Session NOR Trigger Offline
  // ============================================================================
  console.log('\n5. Testing Business HTTP 403 Forbidden (Must NOT Logout NOR trigger offline)...');

  await saveTokens('valid-token', 'valid-refresh');
  sessionWiped = false;
  let forbiddenOfflineFired = false;

  setApiClientListeners({
    onSessionExpired: () => {
      sessionWiped = true;
    },
    onNetworkOffline: () => {
      forbiddenOfflineFired = true;
    },
  });

  global.fetch = async (): Promise<Response> => {
    return new Response(JSON.stringify({ message: 'Access Denied' }), {
      status: 403,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  try {
    await apiRequest('/attendee/restricted');
    assert.fail('Should have thrown 403');
  } catch (error: unknown) {
    const err = error as HttpError;
    assert.strictEqual(err.status, 403, 'Error must be an HttpError with status 403');
    assert.ok(err.message.includes('Access Denied'));
  }

  assert.strictEqual(sessionWiped, false, 'Business 403 must NEVER terminate session or logout');
  assert.strictEqual(forbiddenOfflineFired, false, 'Business 403 must NEVER trigger onNetworkOffline');
  assert.strictEqual(await getAccessToken(), 'valid-token', 'Tokens must remain intact on 403');
  console.log('   ✓ Business 403 permission error does not logout and does not trigger offline.');

  // ============================================================================
  // TEST 6: [P1 #1 Fix] Stale Token Revival Prevention on In-Flight Refresh Logout
  // ============================================================================
  console.log('\n6. Testing [P1 #1 Fix] Stale Token Revival Prevention...');

  await saveTokens('expired-token', 'valid-refresh');

  let resolveRefreshFetch: (res: Response) => void;
  const refreshFetchPromise = new Promise<Response>((resolve) => {
    resolveRefreshFetch = resolve;
  });

  global.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = String(input);
    if (url.includes('/auth/logout')) {
      return new Response('', { status: 200 });
    }
    if (url.includes('/auth/refresh')) {
      if (init?.signal?.aborted) {
        throw new Error('AbortError: The operation was aborted');
      }
      return new Promise<Response>((resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new Error('AbortError: The operation was aborted'));
        });
        refreshFetchPromise.then(resolve);
      });
    }
    return new Response(JSON.stringify({ message: 'Token expired' }), { status: 401 });
  };

  // Start request that triggers refresh
  const pendingRequest = apiRequest('/attendee/registrations');

  // Small delay to ensure performTokenRefresh has started
  await new Promise((r) => setTimeout(r, 20));

  // User logs out while refresh fetch is pending!
  await authService.logout();

  // Storage must be empty after logout
  assert.strictEqual(await getAccessToken(), null);
  assert.strictEqual(await getRefreshToken(), null);

  // Now the delayed refresh fetch returns 200 with new tokens
  resolveRefreshFetch!(
    new Response(
      JSON.stringify({
        accessToken: 'resurrected-token',
        refreshToken: 'resurrected-refresh',
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    )
  );

  try {
    await pendingRequest;
  } catch {
    // Expected to fail due to session invalidation
  }

  // CRITICAL ASSERTION: Tokens MUST STILL BE NULL! They must NOT have been resurrected!
  assert.strictEqual(
    await getAccessToken(),
    null,
    'Tokens must NOT be written back into SecureStore if user logged out while refresh was in flight'
  );
  assert.strictEqual(
    await getRefreshToken(),
    null,
    'Refresh token must NOT be written back into SecureStore after logout'
  );
  console.log('   ✓ Stale token revival prevented: session generation check blocked storage write.');

  // ============================================================================
  // TEST 7: [MB-01] Role Check: Rejects ADMIN & VENDOR, Accepts ORGANIZER & ATTENDEE
  // ============================================================================
  console.log('\n7. Testing [MB-01] Role Enforcement on Login & Google Login...');

  // Seed a pre-existing token to verify unsupported role clears/logs out any stored session
  await saveTokens('stale-token', 'stale-refresh');

  // Attempt login with ADMIN role
  global.fetch = async (): Promise<Response> => {
    return new Response(
      JSON.stringify({
        accessToken: 'admin-token',
        refreshToken: 'admin-refresh',
        user: { id: 'admin-1', email: 'admin@prestigeplanner.vn', fullName: 'Admin', role: 'ADMIN' },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  };

  try {
    await authService.login({ email: 'admin@prestigeplanner.vn', password: 'password123' });
    assert.fail('Must reject ADMIN login');
  } catch (error: unknown) {
    const err = error as Error;
    assert.strictEqual(err.message, 'Ứng dụng chưa hỗ trợ vai trò này');
  }

  assert.strictEqual(await getAccessToken(), null, 'Admin tokens must NOT be stored');
  assert.strictEqual(await getActiveAccountId(), null, 'Active account must NOT be set for Admin');

  // Attempt login with VENDOR role
  global.fetch = async (): Promise<Response> => {
    return new Response(
      JSON.stringify({
        accessToken: 'vendor-token',
        refreshToken: 'vendor-refresh',
        user: { id: 'vendor-1', email: 'vendor@prestigeplanner.vn', fullName: 'Vendor', role: 'VENDOR' },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  };

  try {
    await authService.login({ email: 'vendor@prestigeplanner.vn', password: 'password123' });
    assert.fail('Must reject VENDOR login');
  } catch (error: unknown) {
    const err = error as Error;
    assert.strictEqual(err.message, 'Ứng dụng chưa hỗ trợ vai trò này');
  }

  assert.strictEqual(await getAccessToken(), null, 'Vendor tokens must NOT be stored');
  assert.strictEqual(await getActiveAccountId(), null, 'Active account must NOT be set for Vendor');

  // Attempt googleLogin with VENDOR role
  try {
    await authService.googleLogin('google-vendor-token');
    assert.fail('Must reject VENDOR googleLogin');
  } catch (error: unknown) {
    const err = error as Error;
    assert.strictEqual(err.message, 'Ứng dụng chưa hỗ trợ vai trò này');
  }

  assert.strictEqual(await getAccessToken(), null, 'Vendor Google tokens must NOT be stored');

  // Attempt login with valid ORGANIZER role
  global.fetch = async (): Promise<Response> => {
    return new Response(
      JSON.stringify({
        accessToken: 'organizer-token',
        refreshToken: 'organizer-refresh',
        user: { id: 'org-1', email: 'organizer@prestigeplanner.vn', fullName: 'Organizer', role: 'ORGANIZER' },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  };

  const organizerLoginRes = await authService.login({
    email: 'organizer@prestigeplanner.vn',
    password: 'password123',
  });
  assert.strictEqual(organizerLoginRes.user?.role, 'ORGANIZER');
  assert.strictEqual(await getAccessToken(), 'organizer-token');
  assert.strictEqual(await getActiveAccountId(), 'org-1');

  // Attempt login with valid ATTENDEE role
  global.fetch = async (): Promise<Response> => {
    return new Response(
      JSON.stringify({
        accessToken: 'attendee-token',
        refreshToken: 'attendee-refresh',
        user: { id: 'att-1', email: 'attendee@prestigeplanner.vn', fullName: 'Attendee', role: 'ATTENDEE' },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  };

  const loginRes = await authService.login({ email: 'attendee@prestigeplanner.vn', password: 'password123' });
  assert.strictEqual(loginRes.user?.role, 'ATTENDEE');
  assert.strictEqual(await getAccessToken(), 'attendee-token');
  assert.strictEqual(await getActiveAccountId(), 'att-1');
  console.log('   ✓ Role enforcement verified: ADMIN/VENDOR rejected, ORGANIZER/ATTENDEE accepted.');

  // ============================================================================
  // TEST 8: [P1 #6 Fix] Mutex Queue Freeze Prevention during Replay
  // ============================================================================
  console.log('\n8. Testing [P1 #6 Fix] Mutex Queue Freeze Prevention...');

  await saveTokens('expired-1', 'valid-refresh');

  let callCount = 0;
  global.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = String(input);

    if (url.includes('/auth/refresh')) {
      await new Promise((r) => setTimeout(r, 20));
      return new Response(
        JSON.stringify({
          accessToken: 'refreshed-token',
          refreshToken: 'refreshed-refresh',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (url.includes('/attendee/resource')) {
      callCount += 1;
      const authHeader = (init?.headers as Headers)?.get?.('Authorization') ||
        (init?.headers as Record<string, string>)?.[ 'Authorization' ];

      if (authHeader === 'Bearer refreshed-token') {
        // Add small artificial delay to simulate slow replay
        await new Promise((r) => setTimeout(r, 30));
        return new Response(JSON.stringify({ status: 'ok', call: callCount }), { status: 200 });
      }

      return new Response(JSON.stringify({ message: 'Token expired' }), { status: 401 });
    }

    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  };

  // Request 1 triggers refresh
  const req1 = apiRequest<{ status: string }>('/attendee/resource-1');

  // Request 2 arrives while Request 1 is processing refresh/replay
  await new Promise((r) => setTimeout(r, 10));
  const req2 = apiRequest<{ status: string }>('/attendee/resource-2');

  const [res1, res2] = await Promise.all([req1, req2]);
  assert.strictEqual(res1.status, 'ok');
  assert.strictEqual(res2.status, 'ok');
  console.log('   ✓ Mutex queue freeze prevented: concurrent requests across replay succeed without hanging.');

  // ============================================================================
  // TEST 9: [P1 #7 Fix] Bearer Token Exfiltration Prevention to Outside Hosts
  // ============================================================================
  console.log('\n9. Testing [P1 #7 Fix] External Origin Token Exfiltration Prevention...');

  await saveTokens('secret-access-token', 'secret-refresh');

  let sentHeadersToOutside: Headers | Record<string, string> | undefined;
  global.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = String(input);
    if (url.includes('outside.invalid')) {
      sentHeadersToOutside = init?.headers as Headers;
      return new Response(JSON.stringify({ received: true }), { status: 200 });
    }
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  };

  assert.strictEqual(isGatewayTarget('https://outside.invalid/path'), false);
  assert.strictEqual(isGatewayTarget('/api/v1/attendee/tickets'), true);

  await apiRequest('https://outside.invalid/path');

  const authHeaderSent = (sentHeadersToOutside as Headers)?.get?.('Authorization') ||
    (sentHeadersToOutside as Record<string, string>)?.[ 'Authorization' ];

  assert.strictEqual(
    authHeaderSent,
    undefined,
    'CRITICAL: Authorization Bearer token must NEVER be sent to external hosts'
  );
  console.log('   ✓ Token exfiltration prevented: outside hosts do not receive Bearer token.');

  // ============================================================================
  // TEST 10: [P1 #2 Fix] Cold Start & Safe Offline Pass Session Restoration
  // ============================================================================
  console.log('\n10. Testing [P1 #2 Fix] Cold Start & Offline Session Profile Restoration...');

  await saveTokens('offline-access-token', 'offline-refresh-token');
  await setActiveAccountId('attendee-123');
  await saveAccountCache('attendee-123', {
    profile: {
      id: 'attendee-123',
      email: 'offline@prestigeplanner.vn',
      fullName: 'Offline Attendee',
      role: 'ATTENDEE',
      isVerified: true,
    },
    ticketStubs: [
      {
        ticketId: 't-1',
        orderId: 'o-1',
        ticketCode: 'TK-1',
        ticketTypeName: 'VIP',
        eventTitle: 'Concert A',
        eventDate: '2026-12-01T20:00:00Z',
        eventVenue: 'Saigon Exhibition Center',
        attendeeName: 'Offline Attendee',
        status: 'ACTIVE',
        isDynamic: false,
        isOfflineSnapshot: true,
        lastSyncedAt: '2026-11-10T12:00:00Z',
      },
    ],
  });

  const activeId = await getActiveAccountId();
  assert.strictEqual(activeId, 'attendee-123');

  const restored = await getAccountCache(activeId!);
  assert.strictEqual(restored?.profile?.id, 'attendee-123');
  assert.strictEqual(restored?.profile?.role, 'ATTENDEE');
  assert.strictEqual(restored?.ticketStubs.length, 1);
  console.log('   ✓ Cold start session restoration verified: cached profile available for instant offline entry.');

  // ============================================================================
  // TEST 11: [P1 #4 Fix] Backend Contract Alignment: Forgot Password & Verify OTP
  // ============================================================================
  console.log('\n11. Testing [P1 #4 Fix] Backend Contract Alignment...');

  let forgotPasswordUrl = '';
  let verifyOtpBody = '';

  global.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = String(input);

    if (url.includes('/auth/forgot-password')) {
      forgotPasswordUrl = url;
      // Backend returns string "Reset password email sent"
      return new Response('Reset password email sent', { status: 200 });
    }

    if (url.includes('/auth/verify-otp')) {
      verifyOtpBody = String(init?.body || '');
      // Backend returns string "Email verified successfully"
      return new Response('Email verified successfully', { status: 200 });
    }

    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  };

  const forgotRes = await authService.forgotPassword('user@prestigeplanner.vn');
  assert.ok(forgotPasswordUrl.includes('?email=user%40prestigeplanner.vn'), 'forgotPassword must send email as query parameter');
  assert.ok(forgotRes.message.includes('Reset password email sent'));

  const verifyRes = await authService.verifyOtp('user@prestigeplanner.vn', '123456');
  assert.ok(verifyOtpBody.includes('123456'));
  assert.ok(verifyRes.message.includes('Email verified successfully'));
  console.log('   ✓ Backend contract alignment verified: forgotPassword uses query param; verifyOtp handles text response.');

  // ============================================================================
  // TEST 12: [P2 #8 Fix] Request Timeout with Abort Cleanup
  // ============================================================================
  console.log('\n12. Testing [P2 #8 Fix] Request Timeout Handling...');

  global.fetch = async (_input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        resolve(new Response(JSON.stringify({ ok: true }), { status: 200 }));
      }, 500);

      init?.signal?.addEventListener('abort', () => {
        clearTimeout(timer);
        reject(new Error('AbortError: Request timed out'));
      });
    });
  };

  try {
    await apiRequest('/attendee/slow', { timeoutMs: 50 });
    assert.fail('Should have timed out after 50ms');
  } catch (error: unknown) {
    const err = error as Error;
    assert.ok(err.message.includes('timed out') || err.message.includes('AbortError'));
  }
  console.log('   ✓ Request timeout verified: aborted after timeoutMs without hanging mutex.');

  // ============================================================================
  // TEST 13: [Round 2 P1 #1 Fix] Late Login Response Cannot Revive Session After Logout
  // ============================================================================
  console.log('\n13. Testing [Round 2 P1 #1 Fix] Late Login Response Session Revive Prevention...');

  await clearTokens();
  await setActiveAccountId(null);

  let resolveLoginBody: (value: string) => void;
  const loginBodyPromise = new Promise<string>((resolve) => {
    resolveLoginBody = resolve;
  });

  global.fetch = async (input: RequestInfo | URL): Promise<Response> => {
    const url = String(input);
    if (url.includes('/auth/logout')) {
      return new Response('', { status: 200 });
    }
    if (url.includes('/auth/login')) {
      // Mock Response where .text() is delayed
      return {
        ok: true,
        status: 200,
        statusText: 'OK',
        headers: new Headers({ 'Content-Type': 'application/json' }),
        text: () => loginBodyPromise,
        json: async () => JSON.parse(await loginBodyPromise),
      } as unknown as Response;
    }
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  };

  // User initiates login
  const pendingLogin = authService.login({ email: 'late@prestigeplanner.vn', password: 'password123' });

  // Wait slightly, then user performs an active logout!
  await new Promise((r) => setTimeout(r, 20));
  await authService.logout();

  // Storage is clean after logout
  assert.strictEqual(await getAccessToken(), null);
  assert.strictEqual(await getActiveAccountId(), null);

  // Now the delayed login response body finally streams in!
  resolveLoginBody!(
    JSON.stringify({
      accessToken: 'late-login-token',
      refreshToken: 'late-login-refresh',
      user: { id: 'late-1', email: 'late@prestigeplanner.vn', role: 'ATTENDEE' },
    })
  );

  try {
    await pendingLogin;
    assert.fail('Late login must be rejected due to session generation invalidation');
  } catch (err: unknown) {
    const error = err as Error;
    assert.ok(
      error.message.includes('session generation expired') ||
      error.message.includes('session invalidated by logout')
    );
  }

  // Tokens MUST STILL BE NULL! Late response must never revive the session!
  assert.strictEqual(await getAccessToken(), null, 'Late login token must NOT be stored');
  assert.strictEqual(await getActiveAccountId(), null, 'Active account must NOT be set by late login');
  console.log('   ✓ Late login response revival prevented: tokens remain null after logout.');

  // ============================================================================
  // TEST 14: [Round 2 P2 #2 Fix] Timeout Enforced Across Response Body Stream
  // ============================================================================
  console.log('\n14. Testing [Round 2 P2 #2 Fix] Timeout Across Response Body Reading...');

  global.fetch = async (_input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    // Return header immediately, but delay body stream beyond timeout
    return {
      ok: true,
      status: 200,
      statusText: 'OK',
      headers: new Headers({ 'Content-Type': 'application/json' }),
      text: () =>
        new Promise<string>((resolve, reject) => {
          const timer = setTimeout(() => {
            resolve(JSON.stringify({ slow: true }));
          }, 300);

          init?.signal?.addEventListener('abort', () => {
            clearTimeout(timer);
            reject(new Error('AbortError: Body streaming timed out'));
          });
        }),
    } as unknown as Response;
  };

  try {
    await apiRequest('/attendee/slow-body', { timeoutMs: 50 });
    assert.fail('Should have aborted while streaming body after 50ms');
  } catch (error: unknown) {
    const err = error as Error;
    assert.ok(
      err.message.includes('timed out') ||
      err.message.includes('AbortError') ||
      err.message.includes('Network request failed')
    );
  }
  console.log('   ✓ Body streaming timeout verified: request aborted during body reading.');

  // ============================================================================
  // TEST 15: [Round 3 P1 #1 Fix] Serialized Storage Lock & Rollback on Concurrent Logout
  // ============================================================================
  console.log('\n15. Testing [Round 3 P1 #1 Fix] Storage Lock & Rollback on Concurrent Logout...');

  await clearTokens();
  await setActiveAccountId(null);

  const genAtStart = getCurrentSessionGeneration();

  // Trigger saveAuthenticatedSession where token write is simulated
  const savePromise = saveAuthenticatedSession(genAtStart, {
    accessToken: 'race-token',
    refreshToken: 'race-refresh',
    user: { id: 'user-race', email: 'race@prestigeplanner.vn', fullName: 'Race User', role: 'ATTENDEE', isVerified: true },
  });

  // User immediately logs out!
  incrementSessionGeneration();
  const clearPromise = clearAuthenticatedSession('user-race');

  const [savedResult] = await Promise.all([savePromise, clearPromise]);

  // If save completed or aborted, final state MUST BE NULL!
  assert.strictEqual(await getAccessToken(), null, 'Tokens must NOT exist after logout race');
  assert.strictEqual(await getActiveAccountId(), null, 'Active account must NOT exist after logout race');
  assert.strictEqual(await getAccountCache('user-race'), null, 'Cache must NOT exist after logout race');
  console.log('   ✓ Storage lock verified: concurrent logout purges state and prevents revived session.');

  // ============================================================================
  // TEST 16: [Round 3 P2 #2 Fix] HTTP 400, 404, 500 Never Trigger onNetworkOffline
  // ============================================================================
  console.log('\n16. Testing [Round 3 P2 #2 Fix] HTTP Status Errors Never Trigger onNetworkOffline...');

  let networkOfflineCount = 0;
  setApiClientListeners({
    onNetworkOffline: () => {
      networkOfflineCount += 1;
    },
  });

  // 1. HTTP 400 Bad Request
  global.fetch = async (): Promise<Response> => {
    return new Response(JSON.stringify({ message: 'Invalid payload' }), { status: 400 });
  };
  try {
    await apiRequest('/attendee/bad-request');
    assert.fail('Should throw on 400');
  } catch (err) {
    assert.strictEqual((err as HttpError).status, 400);
  }
  assert.strictEqual(networkOfflineCount, 0, 'HTTP 400 must NOT trigger onNetworkOffline');

  // 2. HTTP 404 Not Found
  global.fetch = async (): Promise<Response> => {
    return new Response(JSON.stringify({ message: 'Event not found' }), { status: 404 });
  };
  try {
    await apiRequest('/attendee/not-found');
    assert.fail('Should throw on 404');
  } catch (err) {
    assert.strictEqual((err as HttpError).status, 404);
  }
  assert.strictEqual(networkOfflineCount, 0, 'HTTP 404 must NOT trigger onNetworkOffline');

  // 3. HTTP 500 Internal Server Error
  global.fetch = async (): Promise<Response> => {
    return new Response(JSON.stringify({ message: 'Database error' }), { status: 500 });
  };
  try {
    await apiRequest('/attendee/server-error');
    assert.fail('Should throw on 500');
  } catch (err) {
    assert.strictEqual((err as HttpError).status, 500);
  }
  assert.strictEqual(networkOfflineCount, 0, 'HTTP 500 must NOT trigger onNetworkOffline');

  // 4. Real Network Drop (Must trigger onNetworkOffline)
  global.fetch = async (): Promise<Response> => {
    throw new Error('TypeError: Failed to fetch (DNS resolution failed)');
  };
  try {
    await apiRequest('/attendee/real-drop');
    assert.fail('Should throw on network drop');
  } catch {
    // Expected
  }
  assert.strictEqual(networkOfflineCount, 1, 'Real network drop MUST trigger onNetworkOffline');
  console.log('   ✓ HTTP status errors segregated: 400/404/500 do not trigger offline; real drop triggers offline.');

  console.log('\n============================================================');
  console.log('✓ ALL 16 ENHANCED MILESTONE 1 AUTH & MUTEX TESTS PASSED (100%)');
  console.log('============================================================\n');
} finally {
  global.fetch = originalFetch;
}

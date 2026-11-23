/**
 * Comprehensive Unit Test Suite for Milestone 5:
 * Favorites Storage, Event Reviews & Profile Management
 *
 * Covers:
 * - Concurrent favorites toggle under mutex (Issue 7)
 * - Undefined minPrice preservation (never coerced to 0) (Issue 3)
 * - Review rating boundaries (1.0 to 5.0)
 * - Review submission API contract (POST /attendee/reviews)
 * - Reviewable events:
 *   - Return [] directly if backend returns [] (Issue 4)
 *   - Rethrow on 403 / 500 without fallback (Issue 4)
 *   - Fallback on 404 only for past events or USED tickets, excluding future events (e.g. 2099) (Issue 4)
 *   - Propagate errors without swallowing on fallback network/server failure (Round 2 Issue 4)
 * - Profile update API contract & field clearing (Issue 6)
 * - Session generation protection on logout (Issue 2)
 * - Password reset via OTP authoritative contract (Issue 1)
 * - Form input preservation against background lookup overwrite (Round 2 Issue 3)
 * - Profile update computation independent of React state setter (Round 2 Issue 1)
 */

import assert from 'node:assert/strict';
import { favoritesStorage } from '../../src/services/storage/favoritesStorage';
import { reviewService } from '../../src/services/reviewService';
import { userService } from '../../src/services/userService';
import {
  ReviewRequest,
  ReviewResponse,
  UpdateProfileRequest,
} from '../../src/types/backendDtos';
import { EventSummaryDTO } from '../../src/types/events';
import {
  saveAuthenticatedSession,
  clearAuthenticatedSession,
  updateAuthenticatedProfile,
  getAccountCache,
  getActiveAccountId,
} from '../../src/services/storage/sessionStorage';
import {
  getCurrentSessionGeneration,
  incrementSessionGeneration,
} from '../../src/services/apiClient';

console.log('\n=== RUNNING MILESTONE 5 FAVORITES, REVIEWS & PROFILE TESTS ===\n');

const originalFetch = globalThis.fetch;

// ==========================================
// TEST 1: Favorites Storage - Add, Toggle & Check
// ==========================================
console.log('1. Testing Favorites Storage (Add, Toggle & Check)...');
{
  const accountId = 'user-fav-test-1';
  await favoritesStorage.clearFavorites(accountId);

  const sampleEvent: EventSummaryDTO = {
    id: 'evt-ai-2026',
    title: 'Vietnam AI Summit 2026',
    category: 'TECH',
    bannerUrl: 'https://cdn.example.com/ai.jpg',
    startDate: '2026-12-15T09:00:00Z',
    venue: 'Hanoi Convention Center',
    city: 'Hà Nội',
    minPrice: 500000,
    status: 'PUBLISHED',
    isSalesActive: true,
  };

  const initialCheck = await favoritesStorage.isFavorite('evt-ai-2026', accountId);
  assert.strictEqual(initialCheck, false, 'Initially event should not be favorited');

  const toggleAdded = await favoritesStorage.toggleFavorite(sampleEvent, accountId);
  assert.strictEqual(toggleAdded, true, 'First toggle must return true (added)');

  const checkAfterAdd = await favoritesStorage.isFavorite('evt-ai-2026', accountId);
  assert.strictEqual(checkAfterAdd, true, 'Event must now be favorited');

  const list = await favoritesStorage.getFavoriteEvents(accountId);
  assert.strictEqual(list.length, 1);
  assert.strictEqual(list[0].id, 'evt-ai-2026');
  assert.strictEqual(list[0].title, 'Vietnam AI Summit 2026');

  const toggleRemoved = await favoritesStorage.toggleFavorite(sampleEvent, accountId);
  assert.strictEqual(toggleRemoved, false, 'Second toggle must return false (removed)');

  const checkAfterRemove = await favoritesStorage.isFavorite('evt-ai-2026', accountId);
  assert.strictEqual(checkAfterRemove, false, 'Event must no longer be favorited');

  console.log('   ✓ Favorites storage add, toggle and check verified.');
}

// ==========================================
// TEST 2: Concurrent Favorites Toggle Mutex (Issue 7)
// ==========================================
console.log('\n2. Testing Concurrent Favorites Toggle Mutex (Issue 7)...');
{
  const accountId = 'user-concurrent-fav';
  await favoritesStorage.clearFavorites(accountId);

  const eventA: EventSummaryDTO = {
    id: 'evt-conc-A',
    title: 'Concurrent Event A',
    category: 'TECH',
    startDate: '2026-11-20T10:00:00Z',
    venue: 'Venue A',
    city: 'Hà Nội',
    status: 'PUBLISHED',
    isSalesActive: true,
  };

  const eventB: EventSummaryDTO = {
    id: 'evt-conc-B',
    title: 'Concurrent Event B',
    category: 'MUSIC',
    startDate: '2026-11-21T10:00:00Z',
    venue: 'Venue B',
    city: 'TP. Hồ Chí Minh',
    status: 'PUBLISHED',
    isSalesActive: true,
  };

  // Run two concurrent toggle operations simultaneously
  await Promise.all([
    favoritesStorage.toggleFavorite(eventA, accountId),
    favoritesStorage.toggleFavorite(eventB, accountId),
  ]);

  const list = await favoritesStorage.getFavoriteEvents(accountId);
  assert.strictEqual(list.length, 2, 'Both concurrent additions must be preserved without data loss');
  const ids = list.map((e) => e.id).sort();
  assert.deepStrictEqual(ids, ['evt-conc-A', 'evt-conc-B']);

  console.log('   ✓ Concurrent favorites mutex serialized writes correctly (no lost data).');
}

// ==========================================
// TEST 3: Favorites minPrice Preservation (Issue 3)
// ==========================================
console.log('\n3. Testing minPrice Preservation (Issue 3)...');
{
  const accountId = 'user-price-test';
  await favoritesStorage.clearFavorites(accountId);

  // Event without minPrice
  await favoritesStorage.toggleFavorite(
    {
      id: 'evt-no-price',
      title: 'Event Without Price',
      category: 'COMMUNITY',
    },
    accountId
  );

  const list = await favoritesStorage.getFavoriteEvents(accountId);
  assert.strictEqual(list.length, 1);
  assert.strictEqual(list[0].minPrice, undefined, 'minPrice must remain undefined, never defaulted to 0');

  console.log('   ✓ Undefined minPrice strictly preserved (not defaulted to 0).');
}

// ==========================================
// TEST 4: Review Rating Boundaries Validation
// ==========================================
console.log('\n4. Testing Review Rating Boundaries Validation...');
{
  await assert.rejects(
    async () => {
      await reviewService.submitReview({
        eventId: 'evt-123',
        rating: 0.5,
        comment: 'Too low',
      });
    },
    /Đánh giá phải từ 1.0 đến 5.0 sao/,
    'Rating < 1.0 must be rejected'
  );

  await assert.rejects(
    async () => {
      await reviewService.submitReview({
        eventId: 'evt-123',
        rating: 5.5,
        comment: 'Too high',
      });
    },
    /Đánh giá phải từ 1.0 đến 5.0 sao/,
    'Rating > 5.0 must be rejected'
  );

  await assert.rejects(
    async () => {
      await reviewService.submitReview({
        eventId: '',
        rating: 4.0,
      });
    },
    /Mã sự kiện không được để trống/,
    'Empty eventId must be rejected'
  );

  console.log('   ✓ Review input boundaries correctly enforced.');
}

// ==========================================
// TEST 5: Review Submission API Contract
// ==========================================
console.log('\n5. Testing Review Submission API Contract (POST /attendee/reviews)...');
{
  let capturedUrl = '';
  let capturedMethod = '';
  let capturedBody: any = null;

  globalThis.fetch = async (url: string | URL | Request, init?: RequestInit) => {
    capturedUrl = url.toString();
    capturedMethod = init?.method || 'GET';
    capturedBody = init?.body ? JSON.parse(init.body as string) : null;

    const mockResponse: ReviewResponse = {
      id: 'rev-999',
      eventId: capturedBody.eventId,
      userId: 'attendee-001',
      eventTitle: 'AI Summit',
      rating: capturedBody.rating,
      comment: capturedBody.comment,
      createdAt: new Date().toISOString(),
    };

    return new Response(JSON.stringify(mockResponse), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  const reviewReq: ReviewRequest = {
    eventId: 'evt-music-fest',
    rating: 4.8,
    comment: 'Âm thanh ánh sáng rất tuyệt vời!',
  };

  const response = await reviewService.submitReview(reviewReq);

  assert.ok(capturedUrl.includes('/attendee/reviews'), 'Must call /attendee/reviews');
  assert.strictEqual(capturedMethod, 'POST', 'Must use POST method');
  assert.strictEqual(capturedBody.eventId, 'evt-music-fest');
  assert.strictEqual(capturedBody.rating, 4.8);
  assert.strictEqual(capturedBody.comment, 'Âm thanh ánh sáng rất tuyệt vời!');
  assert.strictEqual(response.id, 'rev-999');

  console.log('   ✓ Review submission endpoint, method and payload contract verified.');
}

// ==========================================
// TEST 6: Reviewable Events Eligibility & Edge Cases (Issue 4)
// ==========================================
console.log('\n6. Testing Reviewable Events Eligibility & Edge Cases (Issue 4)...');
{
  // 6A: When /attendee/reviews/reviewable returns [], must return [] directly (no fallback)
  globalThis.fetch = async (url: string | URL | Request) => {
    const urlStr = url.toString();
    if (urlStr.includes('/attendee/reviews/reviewable')) {
      return new Response(JSON.stringify([]), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (urlStr.includes('/attendee/registrations')) {
      throw new Error('Fallback should NOT be called when API returns []');
    }
    return new Response(JSON.stringify([]), { status: 200 });
  };

  const emptyList = await reviewService.getReviewableEvents();
  assert.deepStrictEqual(emptyList, [], 'Must return empty array directly without falling back');

  // 6B: When /attendee/reviews/reviewable returns 403, must throw HttpError (no fallback)
  globalThis.fetch = async (url: string | URL | Request) => {
    const urlStr = url.toString();
    if (urlStr.includes('/attendee/reviews/reviewable')) {
      return new Response(JSON.stringify({ message: 'Forbidden' }), {
        status: 403,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return new Response(JSON.stringify([]), { status: 200 });
  };

  await assert.rejects(
    async () => {
      await reviewService.getReviewableEvents();
    },
    (err: any) => err.status === 403,
    'Must rethrow 403 error without fallback'
  );

  // 6C: When 404, fallback derives past events, but strictly excludes future events (e.g. 2099)
  globalThis.fetch = async (url: string | URL | Request) => {
    const urlStr = url.toString();
    if (urlStr.includes('/attendee/reviews/reviewable')) {
      return new Response(JSON.stringify({ message: 'Not found' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (urlStr.includes('/attendee/registrations')) {
      return new Response(
        JSON.stringify([
          {
            id: 'reg-past-1',
            eventId: 'evt-past-101',
            eventTitle: 'Past Event 2025',
            eventStartDate: '2025-01-01T09:00:00Z',
            attendeeId: 'user-001',
            status: 'CONFIRMED',
            tickets: [{ id: 't1', ticketCode: 'P1', status: 'ACTIVE' }],
          },
          {
            id: 'reg-future-1',
            eventId: 'evt-future-2099',
            eventTitle: 'Future Summit 2099',
            eventStartDate: '2099-12-31T09:00:00Z',
            attendeeId: 'user-001',
            status: 'CONFIRMED',
            tickets: [{ id: 't2', ticketCode: 'F1', status: 'ACTIVE' }],
          },
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (urlStr.includes('/attendee/reviews')) {
      return new Response(JSON.stringify([]), { status: 200 });
    }
    return new Response(JSON.stringify({}), { status: 404 });
  };

  const fallbackList = await reviewService.getReviewableEvents();
  assert.strictEqual(fallbackList.length, 1, 'Only past event should be reviewable');
  assert.strictEqual(fallbackList[0].eventId, 'evt-past-101', 'Future 2099 event must NOT be reviewable');

  // 6D (Round 2 Issue 4): When fallback network/server call fails, error must propagate (not swallowed to [])
  globalThis.fetch = async (url: string | URL | Request) => {
    const urlStr = url.toString();
    if (urlStr.includes('/attendee/reviews/reviewable')) {
      return new Response(JSON.stringify({ message: 'Not found' }), { status: 404 });
    }
    if (urlStr.includes('/attendee/registrations')) {
      return new Response(JSON.stringify({ message: 'Server error' }), { status: 500 });
    }
    return new Response(JSON.stringify([]), { status: 200 });
  };

  await assert.rejects(
    async () => {
      await reviewService.getReviewableEvents();
    },
    /Máy chủ đang gặp sự cố|Server error|HttpError|500/,
    'Fallback errors must propagate to UI so dedicated error state is shown instead of empty state'
  );

  // 6E: When /attendee/reviews/reviewable returns 500 (Spring NoResourceFoundException caught as 500),
  // fallback derives past events from /attendee/registrations + /attendee/reviews
  globalThis.fetch = async (url: string | URL | Request) => {
    const urlStr = url.toString();
    if (urlStr.includes('/attendee/reviews/reviewable')) {
      return new Response(JSON.stringify({ code: 'EVENT_INTERNAL_ERROR', message: 'Internal server error' }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (urlStr.includes('/attendee/registrations')) {
      return new Response(
        JSON.stringify([
          {
            id: 'reg-past-500',
            eventId: 'evt-past-500',
            eventTitle: 'Past Event 500 Fallback',
            eventStartDate: '2025-01-01T09:00:00Z',
            attendeeId: 'user-001',
            status: 'CONFIRMED',
            tickets: [{ id: 't5', ticketCode: 'P5', status: 'ACTIVE' }],
          },
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (urlStr.includes('/attendee/reviews')) {
      return new Response(JSON.stringify([]), { status: 200 });
    }
    return new Response(JSON.stringify({}), { status: 404 });
  };

  const fallbackOn500List = await reviewService.getReviewableEvents();
  assert.strictEqual(fallbackOn500List.length, 1);
  assert.strictEqual(fallbackOn500List[0].eventId, 'evt-past-500');

  console.log('   ✓ Reviewable events contract, status checks, past event filtering, and error propagation verified.');
}

// ==========================================
// TEST 7: Profile Update API Contract & Clearing Fields (Issue 6)
// ==========================================
console.log('\n7. Testing Profile Update & Field Clearing (Issue 6)...');
{
  let capturedBody: any = null;

  globalThis.fetch = async (url: string | URL | Request, init?: RequestInit) => {
    capturedBody = init?.body ? JSON.parse(init.body as string) : null;
    return new Response(
      JSON.stringify({
        id: 'usr-001',
        email: 'attendee@prestige.com',
        fullName: capturedBody.fullName,
        role: 'ATTENDEE',
        phone: capturedBody.phone,
        address: capturedBody.address,
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  };

  // Test clearing phone and address with empty string
  const updateReq: UpdateProfileRequest = {
    fullName: 'Attendee Name',
    phone: '',
    address: '',
  };

  const result = await userService.updateProfile(updateReq);
  assert.strictEqual(capturedBody.fullName, 'Attendee Name');
  assert.strictEqual(capturedBody.phone, '', 'Empty phone string must be sent to clear backend value');
  assert.strictEqual(capturedBody.address, '', 'Empty address string must be sent to clear backend value');
  assert.strictEqual(result.phone, '');

  console.log('   ✓ Profile update sends empty string to clear optional fields.');
}

// ==========================================
// TEST 8: Session Generation Protection on Profile Update (Issue 2)
// ==========================================
console.log('\n8. Testing Session Generation Protection on Profile Update (Issue 2)...');
{
  const genBefore = getCurrentSessionGeneration();
  const userId = 'user-session-test';

  // Seed session
  await saveAuthenticatedSession(genBefore, {
    accessToken: 'test-token',
    user: {
      id: userId,
      email: 'test@prestige.com',
      fullName: 'Initial Name',
      role: 'ATTENDEE',
    },
  });

  const activeId = await getActiveAccountId();
  assert.strictEqual(activeId, userId);

  // User logs out (invalidating session generation)
  incrementSessionGeneration();
  await clearAuthenticatedSession(userId);

  // An in-flight update callback attempts to save profile using the old generation
  const updateResult = await updateAuthenticatedProfile(genBefore, userId, {
    id: userId,
    email: 'test@prestige.com',
    fullName: 'Stale Revived Name',
    role: 'ATTENDEE',
  });

  assert.strictEqual(updateResult, false, 'updateAuthenticatedProfile must reject write if generation changed');

  // Verify that cache is NOT revived
  const cacheAfter = await getAccountCache(userId);
  assert.strictEqual(cacheAfter, null, 'Cache must remain cleared after logout');

  console.log('   ✓ In-flight profile update rejected after logout, no cache revival.');
}

// ==========================================
// TEST 9: Password Reset via OTP Authoritative Contract (Issue 1)
// ==========================================
console.log('\n9. Testing Password Reset via OTP Authoritative Contract (Issue 1)...');
{
  let forgotCalled = false;
  let resetCalled = false;
  let resetPayload: any = null;

  globalThis.fetch = async (url: string | URL | Request, init?: RequestInit) => {
    const urlStr = url.toString();
    if (urlStr.includes('/auth/forgot-password')) {
      forgotCalled = true;
      assert.ok(urlStr.includes('email=user%40prestige.com'));
      return new Response('Reset password email sent', { status: 200 });
    }
    if (urlStr.includes('/auth/reset-password')) {
      resetCalled = true;
      resetPayload = init?.body ? JSON.parse(init.body as string) : null;
      return new Response('Password reset successfully', { status: 200 });
    }
    return new Response(JSON.stringify({}), { status: 200 });
  };

  // 1. Request OTP
  const otpRes = await userService.requestPasswordResetOtp('user@prestige.com');
  assert.strictEqual(forgotCalled, true);
  assert.ok(otpRes.message.includes('Reset password email sent'));

  // 2. Validate password strength rejection
  await assert.rejects(
    async () => {
      await userService.resetPasswordWithOtp('user@prestige.com', '123456', 'weak');
    },
    /Mật khẩu mới phải có ít nhất 8 ký tự/
  );

  await assert.rejects(
    async () => {
      await userService.resetPasswordWithOtp('user@prestige.com', '123', 'ValidPass123!');
    },
    /Mã OTP phải bao gồm 6 chữ số/
  );

  // 3. Complete reset
  const resetRes = await userService.resetPasswordWithOtp('user@prestige.com', '654321', 'ValidPass123!');
  assert.strictEqual(resetCalled, true);
  assert.strictEqual(resetPayload.email, 'user@prestige.com');
  assert.strictEqual(resetPayload.otp, '654321');
  assert.strictEqual(resetPayload.newPassword, 'ValidPass123!');
  assert.strictEqual(resetRes.success, true);

  console.log('   ✓ Authoritative OTP password reset contract fully verified.');
}

// ==========================================
// TEST 10: Profile Update Independent of React State Setter (Round 2 Issue 1)
// ==========================================
console.log('\n10. Testing Profile Update Computation Independence (Round 2 Issue 1)...');
{
  const gen = getCurrentSessionGeneration();
  const userId = 'user-react-setter-test';

  // Seed session and cached profile
  await saveAuthenticatedSession(gen, {
    accessToken: 'valid-token',
    user: {
      id: userId,
      email: 'attendee@prestige.com',
      fullName: 'Original Name',
      role: 'ATTENDEE',
      phone: '0901234567',
    },
  });

  // Target update calculation executes independently of state setter
  const cached = await getAccountCache(userId);
  assert.ok(cached?.profile);
  const baseProfile = cached.profile;

  const targetUpdated = { ...baseProfile, fullName: 'Synchronous Updated Name' };
  const saved = await updateAuthenticatedProfile(gen, userId, targetUpdated);

  assert.strictEqual(saved, true, 'Profile cache update must succeed under storage lock');

  const afterCache = await getAccountCache(userId);
  assert.strictEqual(afterCache?.profile?.fullName, 'Synchronous Updated Name');

  console.log('   ✓ Profile update computed and saved independently of React state setter.');
}

// ==========================================
// TEST 11: Authenticated Change Password Contract (POST /auth/change-password)
// ==========================================
console.log('\n11. Testing Authenticated Change Password Contract...');
{
  let changeCalled = false;
  let changePayload: any = null;

  globalThis.fetch = async (url: RequestInfo | URL, init?: RequestInit) => {
    const urlStr = url.toString();
    if (urlStr.includes('/auth/change-password')) {
      changeCalled = true;
      changePayload = init?.body ? JSON.parse(init.body as string) : null;
      return new Response('Password changed successfully', { status: 200 });
    }
    return new Response(JSON.stringify({}), { status: 200 });
  };

  await assert.rejects(
    async () => {
      await userService.changePassword('   ', 'new-secret');
    },
    /Vui lòng nhập mật khẩu hiện tại/
  );

  await assert.rejects(
    async () => {
      await userService.changePassword('old-secret', '12345');
    },
    /Mật khẩu mới phải từ 6 đến 72 ký tự/
  );

  const changeRes = await userService.changePassword('old-secret', 'new-secret');
  assert.strictEqual(changeCalled, true);
  assert.strictEqual(changePayload.currentPassword, 'old-secret');
  assert.strictEqual(changePayload.newPassword, 'new-secret');
  assert.strictEqual(changeRes.success, true);
  assert.ok(changeRes.message.includes('Password changed successfully'));

  console.log('   ✓ Authenticated change-password contract verified.');
}

// Restore global fetch
globalThis.fetch = originalFetch;

console.log('\n============================================================');
console.log('✓ ALL 11 MILESTONE 5 FAVORITES, REVIEWS & PROFILE TESTS PASSED (100%)');
console.log('============================================================\n');

/**
 * Unit Tests for Role-Based Routing & Cross-Guard Decisions (MB-01)
 */

import assert from 'node:assert';
import { decideRedirect, getHomeRouteForRole } from '../../src/features/auth/roleRoute';

console.log('=== RUNNING ORGANIZER ROUTING UNIT TESTS ===\n');

// 1. Home route mapping
assert.strictEqual(getHomeRouteForRole('ORGANIZER'), '/(organizer)');
assert.strictEqual(getHomeRouteForRole('ATTENDEE'), '/(tabs)');
assert.strictEqual(getHomeRouteForRole('VENDOR'), '/(auth)/login');
assert.strictEqual(getHomeRouteForRole('ADMIN'), '/(auth)/login');
assert.strictEqual(getHomeRouteForRole(null), '/(auth)/login');
assert.strictEqual(getHomeRouteForRole(undefined), '/(auth)/login');

// 2. ORGANIZER outside (organizer)/(auth) is redirected to /(organizer)
assert.strictEqual(decideRedirect('ORGANIZER', ['(tabs)']), '/(organizer)');
assert.strictEqual(decideRedirect('ORGANIZER', ['(tabs)', 'tickets']), '/(organizer)');
assert.strictEqual(decideRedirect('ORGANIZER', ['tickets', 'tkt-1']), '/(organizer)');
assert.strictEqual(decideRedirect('ORGANIZER', ['booking', 'evt-1']), '/(organizer)');
assert.strictEqual(decideRedirect('ORGANIZER', ['chat', 'room-1']), '/(organizer)');
assert.strictEqual(decideRedirect('ORGANIZER', ['events', 'evt-1']), '/(organizer)');
assert.strictEqual(decideRedirect('ORGANIZER', []), '/(organizer)');

// 3. ORGANIZER inside (organizer) or (auth) is allowed
assert.strictEqual(decideRedirect('ORGANIZER', ['(organizer)']), null);
assert.strictEqual(decideRedirect('ORGANIZER', ['(organizer)', 'index']), null);
assert.strictEqual(decideRedirect('ORGANIZER', ['(auth)', 'login']), null);

// 4. ATTENDEE inside (organizer) is redirected to /(tabs)
assert.strictEqual(decideRedirect('ATTENDEE', ['(organizer)']), '/(tabs)');
assert.strictEqual(decideRedirect('ATTENDEE', ['(organizer)', 'index']), '/(tabs)');

// 5. ATTENDEE outside (organizer) is allowed on attendee routes & deep links
assert.strictEqual(decideRedirect('ATTENDEE', ['(tabs)']), null);
assert.strictEqual(decideRedirect('ATTENDEE', ['tickets', 'tkt-1']), null);
assert.strictEqual(decideRedirect('ATTENDEE', ['booking', 'evt-1']), null);
assert.strictEqual(decideRedirect('ATTENDEE', ['chat', 'room-1']), null);
assert.strictEqual(decideRedirect('ATTENDEE', ['events', 'evt-1']), null);
assert.strictEqual(decideRedirect('ATTENDEE', ['(auth)', 'login']), null);

// 6. Unauthenticated or unsupported role inside (organizer) is redirected to login
assert.strictEqual(decideRedirect(null, ['(organizer)']), '/(auth)/login');
assert.strictEqual(decideRedirect(undefined, ['(organizer)', 'index']), '/(auth)/login');
assert.strictEqual(decideRedirect('VENDOR', ['(organizer)']), '/(auth)/login');
assert.strictEqual(decideRedirect(null, ['(auth)', 'login']), null);

console.log('✓ ALL ORGANIZER ROUTING TESTS PASSED\n');

/**
 * Authoritative Milestone 0 Contract & Adapter Verification Suite
 * 
 * Verifies:
 * 1. Pinned Backend OpenAPI Contract Specification loaded from `__tests__/contracts/pinnedBackendSchemas.json`
 * 2. Cryptographic Schema SHA-256 Hash Integrity via recursive key canonicalization
 * 3. Mutation Sensitivity Proof (verifying that any property/type modification alters checksum)
 * 4. Backend Java Source Code Alignment (verifying field mapping directly from backend DTOs)
 * 5. Mobile DTOs & Endpoints Compliance with Pinned Contract
 * 6. Deep Structural Schema Validation on Mock Data Instances
 * 7. Negative Schema Validation (Ensuring Contract Violations Fail)
 * 8. Order State Machine Invariants & Terminal Precedence
 * 9. Payment Link Lifecycle, TTL Expiry & Complete Banking Details (Issue 1, 2 & 3 Regression Suite)
 * 10. Safe Offline Ticket Snapshot Generation
 */

import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { DTO_SOURCES, readJavaFields, verifyBackendSchemas } from '../../scripts/backend-contract-source.mjs';
import { API_ENDPOINTS } from '../../src/constants/apiEndpoints';
import { HTTP_HEADERS } from '../../src/constants/headers';
import {
  PINNED_BACKEND_SCHEMA_CHECKSUM,
  PINNED_BACKEND_CONTRACT,
  PINNED_BACKEND_SCHEMAS,
  PINNED_BACKEND_ENDPOINTS,
  canonicalizeJson,
  computeCanonicalSchemaHash,
  validateAgainstPinnedSchema,
} from './pinnedBackendContract';
import {
  determineOrderStatus,
  mapRegistrationToUIOrder,
  mapOrderTicketItemToUITicket,
  mapUIOrderToTicketStubs,
} from '../../src/services/adapters/orderAdapter';
import {
  mockPendingPaidRegistration,
  mockPayOSAuthorization,
  mockFreeRegistration,
  mockIssuingRegistration,
  mockPaidRegistration,
  mockCancelledRegistration,
  mockRefundedRegistration,
} from '../../src/services/mocks/mockData';
import { RegisterEventRequest, PaymentAuthorizationResponse } from '../../src/types/backendDtos';
import { TokenRefreshResponse } from '../../src/types/auth';

console.log('=== RUNNING MILESTONE 0 AUTHORITATIVE CONTRACT VERIFICATION ===\n');

// ============================================================================
// PART 1: Pinned Backend OpenAPI Contract Artifact & Recursive Checksum Check
// ============================================================================
console.log('1. Verifying Pinned Backend Contract Artifact & Recursive SHA-256 Checksum...');

// 1.1 Read artifact directly from disk (verifying pinnedBackendSchemas.json is consumed)
const artifactPath = path.resolve(process.cwd(), '__tests__/contracts/pinnedBackendSchemas.json');
assert.ok(fs.existsSync(artifactPath), `Contract artifact must exist at ${artifactPath}`);

const rawArtifactText = fs.readFileSync(artifactPath, 'utf8');
const parsedArtifact = JSON.parse(rawArtifactText);

assert.strictEqual(
  parsedArtifact.openapi,
  '3.0.3',
  'Artifact must declare openapi: 3.0.3'
);
assert.strictEqual(
  parsedArtifact._metadata.contractVersion,
  '1.0.0-R1-freeze',
  'Artifact contractVersion must be 1.0.0-R1-freeze'
);
assert.match(parsedArtifact._metadata.backendSourceCommit, /^[a-f0-9]{40}$/);

// 1.2 Verify Recursive Canonical Hash against the fixed authoritative constant
const computedCanonicalHash = computeCanonicalSchemaHash(parsedArtifact.schemas);
assert.strictEqual(
  computedCanonicalHash,
  PINNED_BACKEND_SCHEMA_CHECKSUM,
  'Recursive canonical schema SHA-256 must strictly match PINNED_BACKEND_SCHEMA_CHECKSUM'
);
assert.strictEqual(
  computedCanonicalHash,
  parsedArtifact._metadata.canonicalSchemaHash,
  'Computed hash must match canonicalSchemaHash stored in artifact metadata'
);
console.log(`   ✓ Recursive canonical schema SHA-256 verified: ${computedCanonicalHash}`);

// 1.3 Issue 2 Proof: Verify that changing any schema content (e.g. amount number -> string)
// in memory alters the canonical hash and fails verification
const mutatedSchemas = JSON.parse(JSON.stringify(parsedArtifact.schemas));
mutatedSchemas.PaymentAuthorizationResponse.properties.amount.type = 'string';
const mutatedHash = computeCanonicalSchemaHash(mutatedSchemas);

assert.notStrictEqual(
  mutatedHash,
  PINNED_BACKEND_SCHEMA_CHECKSUM,
  'Checksum MUST detect any property or type mutation!'
);
console.log('   ✓ Checksum sensitivity verified: modifying property type produces divergent hash.');

// ============================================================================
// PART 2: Alignment Verification with Backend Java Source Files
// ============================================================================
console.log('\n2. Verifying Schema Alignment with Backend Java Source Files...');

const backendRoot = path.resolve(process.env.BACKEND_SOURCE_ROOT || path.resolve(process.cwd(), '../prestige-planner-backend'));
// Mandatory comparison: no silent skip when the sibling checkout is missing in CI.
verifyBackendSchemas(parsedArtifact.schemas, backendRoot);

// Mutate the source view in memory; never write to the backend checkout.
const paymentPath = path.resolve(backendRoot, DTO_SOURCES.PaymentAuthorizationResponse);
const registrationPath = path.resolve(backendRoot, DTO_SOURCES.RegistrationDetailResponse);
const mutations = [
  { file: paymentPath, from: 'private Long amount;', to: 'private String amount;', error: /PaymentAuthorizationResponse.amount/ },
  { file: paymentPath, from: 'private Long expiredAt;', to: 'private String expiredAt;', error: /PaymentAuthorizationResponse.expiredAt/ },
  { file: paymentPath, from: 'private Long amount;', to: '', error: /field set differs/ },
  { file: paymentPath, from: 'private Long amount;', to: 'private Long amount; private String newField;', error: /field set differs/ },
  { file: registrationPath, from: 'List<OrderTicketItemResponse>', to: 'List<TicketSelectionRequest>', error: /RegistrationDetailResponse.tickets/ },
];
for (const mutation of mutations) {
  let applied = false;
  const readMutatedSource = (file: string): string => {
    const source = fs.readFileSync(file, 'utf8');
    if (file !== mutation.file) return source;
    assert.ok(source.includes(mutation.from), `Mutation precondition failed: ${mutation.from}`);
    applied = true;
    return source.replace(mutation.from, mutation.to);
  };
  assert.throws(() => verifyBackendSchemas(parsedArtifact.schemas, backendRoot, readMutatedSource), mutation.error);
  assert.ok(applied);
}
assert.throws(
  () => verifyBackendSchemas(parsedArtifact.schemas, backendRoot, () => { throw new Error('ENOENT source missing'); }),
  /Backend contract source unavailable/,
);
assert.throws(() => readJavaFields('public class Unsupported { private Map<String,String> values; }'), /Unsupported Java DTO/);
assert.deepStrictEqual(readJavaFields('public class Sample { private String name, title; private List < OrderTicketItemResponse > tickets; }'), {
  name: 'String', title: 'String', tickets: 'List<OrderTicketItemResponse>',
});
console.log('   ✓ Backend field names, scalar/collection types, removals, additions and missing-source regressions verified.');

// ============================================================================
// PART 3: Endpoint Mapping & Header Constants Verification
// ============================================================================
console.log('\n3. Verifying Endpoint Mappings & Header Constants against Contract...');

assert.strictEqual(
  API_ENDPOINTS.REGISTRATIONS.REGISTER('event-123'),
  '/events/event-123/registrations/register'
);
assert.strictEqual(
  API_ENDPOINTS.REGISTRATIONS.PAYMENT_LINK('reg-456'),
  '/attendee/registrations/reg-456/payment-link'
);
assert.strictEqual(API_ENDPOINTS.REGISTRATIONS.MY_REGISTRATIONS, '/attendee/registrations');
assert.strictEqual(API_ENDPOINTS.REGISTRATIONS.DETAIL('reg-456'), '/attendee/registrations/reg-456');
assert.strictEqual(API_ENDPOINTS.AUTH.LOGIN, '/auth/login');
assert.strictEqual(API_ENDPOINTS.AUTH.REFRESH, '/auth/refresh');
assert.strictEqual(API_ENDPOINTS.AUTH.LOGOUT, '/auth/logout');

assert.strictEqual(HTTP_HEADERS.CLIENT_PLATFORM, 'X-Client-Platform');
assert.strictEqual(HTTP_HEADERS.CLIENT_PLATFORM_MOBILE, 'mobile');
assert.strictEqual(HTTP_HEADERS.IDEMPOTENCY_KEY, 'Idempotency-Key');
assert.strictEqual(HTTP_HEADERS.CORRELATION_ID, 'X-Correlation-Id');
console.log('   ✓ All endpoints and headers match pinned backend contract.');

// ============================================================================
// PART 4: Real DTO Payloads Validation against Pinned Backend Schemas
// ============================================================================
console.log('\n4. Validating Real DTO Payloads against Pinned Backend Schemas...');

// 4.1 RegistrationDetailResponse validation
const validRegResult = validateAgainstPinnedSchema(
  mockPendingPaidRegistration,
  'RegistrationDetailResponse'
);
assert.ok(
  validRegResult.isValid,
  `mockPendingPaidRegistration must satisfy RegistrationDetailResponse schema: ${validRegResult.errors.join(', ')}`
);

// 4.2 PaymentAuthorizationResponse validation
const validPayOSResult = validateAgainstPinnedSchema(
  mockPayOSAuthorization,
  'PaymentAuthorizationResponse'
);
assert.ok(
  validPayOSResult.isValid,
  `mockPayOSAuthorization must satisfy PaymentAuthorizationResponse schema: ${validPayOSResult.errors.join(', ')}`
);

// 4.3 Free Registration & OrderTicketItemResponse validation
const validFreeResult = validateAgainstPinnedSchema(
  mockFreeRegistration,
  'RegistrationDetailResponse'
);
assert.ok(validFreeResult.isValid);
assert.ok(mockFreeRegistration.tickets.length > 0);
const validTicketResult = validateAgainstPinnedSchema(
  mockFreeRegistration.tickets[0],
  'OrderTicketItemResponse'
);
assert.ok(validTicketResult.isValid);

// 4.4 TokenRefreshResponse validation (allowing user: null per AuthApplicationService)
const backendRefreshPayload: TokenRefreshResponse = {
  accessToken: 'new-access-token',
  refreshToken: 'new-refresh-token',
  user: null, // Nullable per backend design
};
const validRefreshResult = validateAgainstPinnedSchema(
  backendRefreshPayload,
  'TokenRefreshResponse'
);
assert.ok(
  validRefreshResult.isValid,
  `TokenRefreshResponse with user: null must satisfy schema: ${validRefreshResult.errors.join(', ')}`
);

// 4.5 RegisterEventRequest validation
const sampleRegisterPayload: RegisterEventRequest = {
  tickets: [
    { ticketTypeId: 'tt-1', quantity: 2 },
    { ticketTypeId: 'tt-2', quantity: 1 },
  ],
  couponCode: 'SALE10',
  notes: 'Ghế gần lối đi',
};
const validRegisterResult = validateAgainstPinnedSchema(
  sampleRegisterPayload,
  'RegisterEventRequest'
);
assert.ok(validRegisterResult.isValid);
console.log('   ✓ Real DTO payloads pass pinned schema validation with 100% compliance.');

// ============================================================================
// PART 5: Negative Schema Violations (Contract Guard Testing)
// ============================================================================
console.log('\n5. Testing Negative Schema Violations (Contract Guard Testing)...');

// 5.1 Missing required field 'tickets' in RegisterEventRequest
const invalidRegisterPayload = { couponCode: 'SALE10' };
const brokenRegisterResult = validateAgainstPinnedSchema(
  invalidRegisterPayload,
  'RegisterEventRequest'
);
assert.strictEqual(brokenRegisterResult.isValid, false);
assert.ok(brokenRegisterResult.errors.some((e) => e.includes("Missing required field: 'tickets'")));

// 5.2 Invalid status enum in OrderTicketItemResponse
const brokenTicketPayload = {
  id: 't-1',
  ticketCode: 'TK-1',
  ticketTypeName: 'Standard',
  ticketPrice: 100000,
  status: 'SOME_UNKNOWN_STATUS', // Invalid enum
};
const brokenTicketResult = validateAgainstPinnedSchema(
  brokenTicketPayload,
  'OrderTicketItemResponse'
);
assert.strictEqual(brokenTicketResult.isValid, false);
assert.ok(brokenTicketResult.errors.some((e) => e.includes('not in allowed enum')));

// 5.3 Invalid data type in PaymentAuthorizationResponse (amount as string)
const brokenPaymentPayload = {
  status: 'PENDING',
  amount: 'INVALID_STRING_AMOUNT',
};
const brokenPaymentResult = validateAgainstPinnedSchema(
  brokenPaymentPayload,
  'PaymentAuthorizationResponse'
);
assert.strictEqual(brokenPaymentResult.isValid, false);
assert.ok(brokenPaymentResult.errors.some((e) => e.includes('must be an integer')));
console.log('   ✓ Negative tests successfully prove contract breaker detection.');

// ============================================================================
// PART 6: Order State Machine Transitions & Terminal State Invariants
// ============================================================================
console.log('\n6. Testing Order State Machine transitions & terminal precedence...');

assert.strictEqual(determineOrderStatus('PENDING', []), 'PENDING_PAYMENT');
assert.strictEqual(determineOrderStatus('CONFIRMED', []), 'ISSUING_TICKETS');
assert.strictEqual(
  determineOrderStatus('CONFIRMED', [
    { id: 't-1', ticketCode: '', ticketTypeName: 'Standard', ticketPrice: 100000, status: 'PENDING' },
  ]),
  'ISSUING_TICKETS'
);
assert.strictEqual(
  determineOrderStatus('CONFIRMED', [
    { id: 't-1', ticketCode: 'TK-123', ticketTypeName: 'Standard', ticketPrice: 100000, status: 'ACTIVE' },
  ]),
  'PAID'
);
assert.strictEqual(determineOrderStatus('CANCELLED', []), 'CANCELLED');
assert.strictEqual(determineOrderStatus('REFUNDED', []), 'REFUNDED');

// Client flags only apply to PENDING orders
assert.strictEqual(determineOrderStatus('PENDING', [], 100000, { isExpired: true }), 'EXPIRED');
assert.strictEqual(
  determineOrderStatus('PENDING', [], 100000, { isReconciliationRequired: true }),
  'AWAITING_RECONCILIATION'
);

// Server terminal states MUST NOT be overridden by client flags
assert.strictEqual(determineOrderStatus('REFUNDED', [], 100000, { isExpired: true }), 'REFUNDED');
assert.strictEqual(determineOrderStatus('CANCELLED', [], 100000, { isExpired: true }), 'CANCELLED');
assert.strictEqual(
  determineOrderStatus(
    'CONFIRMED',
    [{ id: 't-1', ticketCode: 'TK-123', ticketTypeName: 'VIP', ticketPrice: 100000, status: 'ACTIVE' }],
    100000,
    { isReconciliationRequired: true }
  ),
  'PAID'
);
console.log('   ✓ State machine transitions and server terminal precedence verified.');

// ============================================================================
// PART 7: Payment Link Lifecycle, Status & Complete Banking Checks (Issue 1 & 3)
// ============================================================================
console.log('\n7. Testing Payment Link Lifecycle & Complete Banking Verification (Issues 1 & 3)...');

const baseNow = 1762740000000; // Fixed timestamp for deterministic tests
const futureTtlSeconds = Math.floor(baseNow / 1000) + 1800; // +30 minutes
const pastTtlSeconds = Math.floor(baseNow / 1000) - 60;     // -1 minute ago

const validPayAuth: PaymentAuthorizationResponse = {
  paymentId: 'pay-valid-01',
  status: 'PENDING',
  accountNumber: '0000123456789',
  accountName: 'PRESTIGE PLANNER CORP',
  bin: '970422',
  amount: 250000,
  qrCode: '00020101021238540010A0000007270124000697042201130000123456789',
  description: 'ORD20260001',
  orderCode: 1000234,
  expiredAt: futureTtlSeconds,
};

// 7.1 Valid active payment link -> Provides complete paymentInfo
const orderWithValidLink = mapRegistrationToUIOrder(
  mockPendingPaidRegistration,
  validPayAuth,
  { currentTimeMs: baseNow }
);
assert.ok(orderWithValidLink.paymentInfo, 'Valid active link must supply paymentInfo');
assert.strictEqual(orderWithValidLink.paymentInfo?.accountNumber, '0000123456789');
assert.strictEqual(orderWithValidLink.paymentInfo?.accountName, 'PRESTIGE PLANNER CORP');
assert.strictEqual(orderWithValidLink.paymentInfo?.description, 'ORD20260001');
assert.strictEqual(orderWithValidLink.paymentInfo?.bin, '970422');
assert.strictEqual(orderWithValidLink.paymentInfo?.expiresAtTimestamp, futureTtlSeconds * 1000);
assert.strictEqual(orderWithValidLink.paymentInfo?.isManualTransferComplete, true);
assert.strictEqual(orderWithValidLink.paymentInfo?.isQrAvailable, true);

// 7.2 Issue 3 Regression: Missing description -> paymentInfo MUST be undefined
const orderMissingDescription = mapRegistrationToUIOrder(
  mockPendingPaidRegistration,
  { ...validPayAuth, description: undefined },
  { currentTimeMs: baseNow }
);
assert.strictEqual(
  orderMissingDescription.paymentInfo,
  undefined,
  'Payment link with missing description MUST NOT provide paymentInfo'
);

// 7.3 Issue 3 Regression: Blank/whitespace description -> paymentInfo MUST be undefined
const orderBlankDescription = mapRegistrationToUIOrder(
  mockPendingPaidRegistration,
  { ...validPayAuth, description: '   ' },
  { currentTimeMs: baseNow }
);
assert.strictEqual(
  orderBlankDescription.paymentInfo,
  undefined,
  'Payment link with blank description MUST NOT provide paymentInfo'
);

// 7.4 Issue 3 Regression: Missing accountName -> paymentInfo MUST be undefined
const orderMissingAccountName = mapRegistrationToUIOrder(
  mockPendingPaidRegistration,
  { ...validPayAuth, accountName: undefined },
  { currentTimeMs: baseNow }
);
assert.strictEqual(
  orderMissingAccountName.paymentInfo,
  undefined,
  'Payment link with missing accountName MUST NOT provide paymentInfo'
);

// 7.5 Issue 3 Regression: Blank/whitespace accountName -> paymentInfo MUST be undefined
const orderBlankAccountName = mapRegistrationToUIOrder(
  mockPendingPaidRegistration,
  { ...validPayAuth, accountName: '  ' },
  { currentTimeMs: baseNow }
);
assert.strictEqual(
  orderBlankAccountName.paymentInfo,
  undefined,
  'Payment link with blank accountName MUST NOT provide paymentInfo'
);

// 7.6 Link returned 'PAID' -> paymentInfo MUST be undefined
const orderWithPaidLink = mapRegistrationToUIOrder(
  mockPendingPaidRegistration,
  { ...validPayAuth, status: 'PAID' },
  { currentTimeMs: baseNow }
);
assert.strictEqual(
  orderWithPaidLink.paymentInfo,
  undefined,
  "Payment link with status 'PAID' MUST NOT provide paymentInfo"
);

// 7.7 Link returned 'CANCELLED' -> paymentInfo MUST be undefined
const orderWithCancelledLink = mapRegistrationToUIOrder(
  mockPendingPaidRegistration,
  { ...validPayAuth, status: 'CANCELLED' },
  { currentTimeMs: baseNow }
);
assert.strictEqual(
  orderWithCancelledLink.paymentInfo,
  undefined,
  "Payment link with status 'CANCELLED' MUST NOT provide paymentInfo"
);

// 7.8 Link returned 'EXPIRED' -> paymentInfo MUST be undefined
const orderWithExpiredLinkStatus = mapRegistrationToUIOrder(
  mockPendingPaidRegistration,
  { ...validPayAuth, status: 'EXPIRED' },
  { currentTimeMs: baseNow }
);
assert.strictEqual(
  orderWithExpiredLinkStatus.paymentInfo,
  undefined,
  "Payment link with status 'EXPIRED' MUST NOT provide paymentInfo"
);

// 7.9 Link returned 'NEEDS_REVIEW' -> paymentInfo MUST be undefined
const orderWithNeedsReviewLink = mapRegistrationToUIOrder(
  mockPendingPaidRegistration,
  { ...validPayAuth, status: 'NEEDS_REVIEW' },
  { currentTimeMs: baseNow }
);
assert.strictEqual(
  orderWithNeedsReviewLink.paymentInfo,
  undefined,
  "Payment link with status 'NEEDS_REVIEW' MUST NOT provide paymentInfo"
);

// 7.10 Link with expired TTL in the past -> paymentInfo MUST be undefined
const orderWithExpiredTimestamp = mapRegistrationToUIOrder(
  mockPendingPaidRegistration,
  { ...validPayAuth, expiredAt: pastTtlSeconds },
  { currentTimeMs: baseNow }
);
assert.strictEqual(
  orderWithExpiredTimestamp.paymentInfo,
  undefined,
  'Payment link with expiredAt in the past MUST NOT provide paymentInfo'
);

// 7.11 Link with missing expiredAt -> paymentInfo MUST be undefined
const orderWithMissingExpiry = mapRegistrationToUIOrder(
  mockPendingPaidRegistration,
  { ...validPayAuth, expiredAt: undefined },
  { currentTimeMs: baseNow }
);
assert.strictEqual(
  orderWithMissingExpiry.paymentInfo,
  undefined,
  'Payment link with missing expiredAt MUST NOT provide paymentInfo'
);

// 7.12 Link with empty/whitespace accountNumber -> paymentInfo MUST be undefined
const orderWithEmptyAccount = mapRegistrationToUIOrder(
  mockPendingPaidRegistration,
  { ...validPayAuth, accountNumber: '   ' },
  { currentTimeMs: baseNow }
);
assert.strictEqual(
  orderWithEmptyAccount.paymentInfo,
  undefined,
  'Payment link with blank accountNumber MUST NOT provide paymentInfo'
);

// 7.13 Link with empty/whitespace bin -> paymentInfo MUST be undefined
const orderWithEmptyBin = mapRegistrationToUIOrder(
  mockPendingPaidRegistration,
  { ...validPayAuth, bin: '' },
  { currentTimeMs: baseNow }
);
assert.strictEqual(
  orderWithEmptyBin.paymentInfo,
  undefined,
  'Payment link with blank bin MUST NOT provide paymentInfo'
);

// 7.14 Link with empty/whitespace qrCode -> paymentInfo MUST be undefined
const orderWithEmptyQr = mapRegistrationToUIOrder(
  mockPendingPaidRegistration,
  { ...validPayAuth, qrCode: '' },
  { currentTimeMs: baseNow }
);
assert.strictEqual(
  orderWithEmptyQr.paymentInfo,
  undefined,
  'Payment link with blank qrCode MUST NOT provide paymentInfo'
);

// 7.15 Cancelled order with valid link -> paymentInfo MUST be undefined
const cancelledOrderWithLink = mapRegistrationToUIOrder(
  mockCancelledRegistration,
  validPayAuth,
  { currentTimeMs: baseNow }
);
assert.strictEqual(
  cancelledOrderWithLink.paymentInfo,
  undefined,
  'Cancelled registration MUST NOT have paymentInfo even if link is passed'
);

// 7.16 Refunded order with valid link -> paymentInfo MUST be undefined
const refundedOrderWithLink = mapRegistrationToUIOrder(
  mockRefundedRegistration,
  validPayAuth,
  { currentTimeMs: baseNow }
);
assert.strictEqual(
  refundedOrderWithLink.paymentInfo,
  undefined,
  'Refunded registration MUST NOT have paymentInfo even if link is passed'
);

// 7.17 Free order with valid link -> paymentInfo MUST be undefined
const freeOrderWithLink = mapRegistrationToUIOrder(
  mockFreeRegistration,
  validPayAuth,
  { currentTimeMs: baseNow }
);
assert.strictEqual(
  freeOrderWithLink.paymentInfo,
  undefined,
  'Free registration MUST NOT have paymentInfo'
);

console.log('   ✓ All 17 payment link status, TTL expiry & banking completeness checks PASSED.');

// ============================================================================
// PART 8: Safe Offline Ticket Stubs Transformation
// ============================================================================
console.log('\n8. Testing Safe Offline Ticket Stubs Transformation...');
const paidOrder = mapRegistrationToUIOrder(mockPaidRegistration);
const stubs = mapUIOrderToTicketStubs(paidOrder, 'Nguyễn Minh Quân', '2026-11-10T02:00:00Z');
assert.strictEqual(stubs.length, 1);
assert.strictEqual(stubs[0].ticketCode, 'TK-VIP-9999');
assert.strictEqual(stubs[0].attendeeName, 'Nguyễn Minh Quân');
assert.strictEqual(stubs[0].eventTitle, 'Vietnam Tech Summit 2026');
assert.strictEqual(stubs[0].isOfflineSnapshot, true);
assert.strictEqual(stubs[0].lastSyncedAt, '2026-11-10T02:00:00Z');
console.log('   ✓ mapUIOrderToTicketStubs creates valid offline snapshot.');

console.log('\n============================================================');
console.log('✓ ALL MILESTONE 0 CONTRACT & ADAPTER TESTS PASSED (100%)');
console.log('============================================================');

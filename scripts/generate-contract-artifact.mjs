/**
 * Backend Contract & OpenAPI Schema Artifact Generator / Verifier
 * 
 * Inspects Java Spring Boot backend controllers & DTOs in prestige-planner-backend,
 * derives DTO field types and exports a source-derived contract snapshot
 * artifact to `__tests__/contracts/pinnedBackendSchemas.json` with a recursive canonical SHA-256 hash.
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { deriveSourceSchemas, verifyBackendSchemas, DTO_SOURCES } from './backend-contract-source.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const projectRoot = path.resolve(__dirname, '..');
const backendRoot = path.resolve(process.env.BACKEND_SOURCE_ROOT || path.resolve(projectRoot, '../prestige-planner-backend'));
const outputDir = path.resolve(projectRoot, '__tests__/contracts');
const outputFile = path.resolve(outputDir, 'pinnedBackendSchemas.json');

/**
 * Recursively canonicalizes JSON values by sorting all object keys alphabetically.
 */
export function canonicalizeJson(value) {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return '[' + value.map(canonicalizeJson).join(',') + ']';
  }
  const obj = value;
  const sortedKeys = Object.keys(obj).sort();
  return (
    '{' +
    sortedKeys
      .map((key) => JSON.stringify(key) + ':' + canonicalizeJson(obj[key]))
      .join(',') +
    '}'
  );
}

export function computeCanonicalSchemaHash(value) {
  const canonical = canonicalizeJson(value);
  return crypto.createHash('sha256').update(canonical, 'utf8').digest('hex');
}

console.log('--- GENERATING / VERIFYING BACKEND CONTRACT ARTIFACT ---');

// Reviewed business constraints; wire field names/types are derived from Java below.
const BACKEND_SCHEMA_OVERLAYS = {
  TicketSelectionRequest: {
    type: 'object',
    required: ['quantity', 'ticketTypeId'],
    properties: {
      quantity: { type: 'integer', minimum: 1 },
      ticketTypeId: { type: 'string', format: 'uuid' },
    },
  },
  RegisterEventRequest: {
    type: 'object',
    required: ['tickets'],
    properties: {
      couponCode: { type: 'string', nullable: true },
      notes: { type: 'string', nullable: true },
      tickets: {
        type: 'array',
        items: { $ref: 'TicketSelectionRequest' },
      },
    },
  },
  OrderTicketItemResponse: {
    type: 'object',
    required: ['id', 'status', 'ticketCode', 'ticketPrice', 'ticketTypeName'],
    properties: {
      checkedInAt: { type: 'string', format: 'date-time', nullable: true },
      id: { type: 'string', format: 'uuid' },
      qrCodeToken: { type: 'string', nullable: true },
      qrImageUrl: { type: 'string', nullable: true },
      status: {
        type: 'string',
        enum: ['ACTIVE', 'CANCELLED', 'PENDING', 'REFUNDED', 'USED'],
      },
      ticketCode: { type: 'string' },
      ticketPrice: { type: 'number' },
      ticketTypeName: { type: 'string' },
    },
  },
  RegistrationDetailResponse: {
    type: 'object',
    required: [
      'attendeeEmail',
      'attendeeId',
      'attendeeName',
      'createdAt',
      'eventId',
      'eventTitle',
      'finalAmount',
      'id',
      'status',
      'tickets',
      'totalAmount',
    ],
    properties: {
      attendeeEmail: { type: 'string', format: 'email' },
      attendeeId: { type: 'string', format: 'uuid' },
      attendeeName: { type: 'string' },
      cancelledAt: { type: 'string', format: 'date-time', nullable: true },
      confirmedAt: { type: 'string', format: 'date-time', nullable: true },
      couponCode: { type: 'string', nullable: true },
      createdAt: { type: 'string', format: 'date-time' },
      discountAmount: { type: 'number', nullable: true },
      eventBannerUrl: { type: 'string', nullable: true },
      eventCategory: { type: 'string', nullable: true },
      eventEndDate: { type: 'string', format: 'date-time', nullable: true },
      eventId: { type: 'string', format: 'uuid' },
      eventSlug: { type: 'string', nullable: true },
      eventStartDate: { type: 'string', format: 'date-time', nullable: true },
      eventTitle: { type: 'string' },
      eventVenue: { type: 'string', nullable: true },
      finalAmount: { type: 'number' },
      id: { type: 'string', format: 'uuid' },
      notes: { type: 'string', nullable: true },
      orderNumber: { type: 'string', nullable: true },
      paymentUrl: { type: 'string', nullable: true },
      status: {
        type: 'string',
        enum: ['CANCELLED', 'CONFIRMED', 'PENDING', 'REFUNDED'],
      },
      tickets: {
        type: 'array',
        items: { $ref: 'OrderTicketItemResponse' },
      },
      totalAmount: { type: 'number' },
    },
  },
  PaymentAuthorizationResponse: {
    type: 'object',
    required: ['status'],
    properties: {
      accountName: { type: 'string', nullable: true },
      accountNumber: { type: 'string', nullable: true },
      amount: { type: 'number', nullable: true },
      bin: { type: 'string', nullable: true },
      description: { type: 'string', nullable: true },
      expiredAt: { type: 'integer', nullable: true },
      message: { type: 'string', nullable: true },
      orderCode: { type: 'integer', nullable: true },
      paymentId: { type: 'string', nullable: true },
      paymentUrl: { type: 'string', nullable: true },
      qrCode: { type: 'string', nullable: true },
      status: { type: 'string' },
    },
  },
  TokenRefreshResponse: {
    type: 'object',
    required: ['accessToken'],
    properties: {
      accessToken: { type: 'string' },
      refreshToken: { type: 'string', nullable: true },
      user: { type: 'object', nullable: true },
    },
  },
  DynamicQrResponse: {
    type: 'object',
    required: ['expiresAt', 'qrToken', 'ticketId', 'ttlSeconds'],
    properties: {
      expiresAt: { type: 'string', format: 'date-time' },
      qrToken: { type: 'string' },
      ticketId: { type: 'string' },
      ttlSeconds: { type: 'integer', minimum: 1 },
    },
  },
};

export const BACKEND_ENDPOINTS = {
  AUTH_LOGIN: {
    path: '/api/v1/auth/login',
    method: 'POST',
    ownerService: 'Auth Service',
    requiredHeaders: ['X-Client-Platform'],
    responseSchema: 'AuthResponse',
    targetRelease: 'RELEASE_1',
  },
  AUTH_REFRESH: {
    path: '/api/v1/auth/refresh',
    method: 'POST',
    ownerService: 'Auth Service',
    responseSchema: 'TokenRefreshResponse',
    targetRelease: 'RELEASE_1',
  },
  AUTH_LOGOUT: {
    path: '/api/v1/auth/logout',
    method: 'POST',
    ownerService: 'Auth Service',
    responseSchema: 'String',
    targetRelease: 'RELEASE_1',
  },
  REGISTER_EVENT: {
    path: '/api/v1/events/{eventId}/registrations/register',
    method: 'POST',
    ownerService: 'Order Service',
    requiredHeaders: ['Idempotency-Key'],
    pathParameters: ['eventId'],
    requestBodySchema: 'RegisterEventRequest',
    responseSchema: 'RegistrationDetailResponse',
    targetRelease: 'RELEASE_1',
  },
  PAYMENT_LINK: {
    path: '/api/v1/attendee/registrations/{registrationId}/payment-link',
    method: 'POST',
    ownerService: 'Order Service',
    pathParameters: ['registrationId'],
    responseSchema: 'PaymentAuthorizationResponse',
    targetRelease: 'RELEASE_1',
  },
  MINE_REGISTRATIONS: {
    path: '/api/v1/attendee/registrations',
    method: 'GET',
    ownerService: 'Order Service',
    responseSchema: 'RegistrationDetailResponse',
    isCollection: true,
    targetRelease: 'RELEASE_1',
  },
  REGISTRATION_DETAIL: {
    path: '/api/v1/attendee/registrations/{registrationId}',
    method: 'GET',
    ownerService: 'Order Service',
    pathParameters: ['registrationId'],
    responseSchema: 'RegistrationDetailResponse',
    targetRelease: 'RELEASE_1',
  },
  CANCEL_REGISTRATION: {
    path: '/api/v1/events/{eventId}/registrations/{registrationId}/cancel',
    method: 'POST',
    ownerService: 'Order Service',
    pathParameters: ['eventId', 'registrationId'],
    responseSchema: 'RegistrationDetailResponse',
    targetRelease: 'RELEASE_1',
  },
};

// Missing sources or unsupported DTO types fail before any artifact is written.
export const BACKEND_SCHEMAS = deriveSourceSchemas(BACKEND_SCHEMA_OVERLAYS, backendRoot);
verifyBackendSchemas(BACKEND_SCHEMAS, backendRoot);
const backendSourceCommit = execFileSync('git', [
  '-c', `safe.directory=${backendRoot.replaceAll('\\', '/')}`,
  '-C', backendRoot, 'rev-parse', 'HEAD',
], { encoding: 'utf8' }).trim();
const sourceFiles = Object.fromEntries(Object.entries(DTO_SOURCES).map(([schema, file]) => [schema, {
  file: path.basename(file),
  sha256: crypto.createHash('sha256').update(fs.readFileSync(path.join(backendRoot, file))).digest('hex'),
}]));

// 3. Compute Recursive Canonical SHA-256 Hash of the Schemas
const canonicalSchemaHash = computeCanonicalSchemaHash(BACKEND_SCHEMAS);
console.log(`✓ Computed recursive canonical schema SHA-256: ${canonicalSchemaHash}`);

// 4. Construct Complete OpenAPI 3.0.3 Contract Document
const contractDocument = {
  $schema: 'https://spec.openapis.org/oas/3.0/schema/2021-09-28',
  openapi: '3.0.3',
  info: {
    title: 'Prestige Planner API Gateway Contract',
    version: '1.0.0-R1-freeze',
    description: 'DTO shapes derived from backend Java sources; reviewed business overlays and endpoint registry. Not a Springdoc OpenAPI export. DynamicQrResponse is a proposed Release 2 contract.',
  },
  _metadata: {
    contractVersion: '1.0.0-R1-freeze',
    backendSourceCommit,
    sourceFiles,
    proposedSchemas: ['DynamicQrResponse'],
    canonicalSchemaHash,
    pinnedDate: '2026-11-10',
  },
  endpoints: BACKEND_ENDPOINTS,
  schemas: BACKEND_SCHEMAS,
};

// 5. Ensure Output Directory & Write Artifact
if (!fs.existsSync(outputDir)) {
  fs.mkdirSync(outputDir, { recursive: true });
}
fs.writeFileSync(outputFile, JSON.stringify(contractDocument, null, 2), 'utf8');
console.log(`✓ Contract artifact successfully written to: ${outputFile}`);


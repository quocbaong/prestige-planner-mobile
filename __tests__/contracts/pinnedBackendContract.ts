/**
 * Pinned DTO contract snapshot derived from backend Java source.
 * Source commit/file hashes live in the JSON artifact. This is not a Springdoc export.
 * 
 * Target Services: Auth Service, Order Service, Ticket Service, Event Service
 * Reads directly from `__tests__/contracts/pinnedBackendSchemas.json` artifact.
 */

import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

export interface PinnedPropertyDef {
  type: 'string' | 'number' | 'integer' | 'boolean' | 'array' | 'object';
  format?: 'uuid' | 'date-time' | 'email';
  enum?: string[];
  nullable?: boolean;
  minimum?: number;
  description?: string;
  items?: {
    type?: string;
    $ref?: string;
  };
}

export interface PinnedSchemaDef {
  type: 'object';
  required: string[];
  properties: Record<string, PinnedPropertyDef>;
  description?: string;
}

export interface PinnedEndpointDef {
  path: string;
  method: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH';
  ownerService: string;
  requiredHeaders?: string[];
  pathParameters?: string[];
  requestBodySchema?: string;
  responseSchema: string;
  isCollection?: boolean;
  targetRelease: 'RELEASE_1' | 'RELEASE_2';
}

/**
 * FIXED authoritative checksum string pinned to the backend artifact.
 * Any property mutation in backend schemas will fail against this checksum.
 */
export const PINNED_BACKEND_SCHEMA_CHECKSUM =
  '06282877d676d6f8709e7c96f750516ed9ca6293df0b26b3b704f67c9c7d19cf';

/**
 * Recursively canonicalizes JSON values by sorting all object keys alphabetically.
 */
export function canonicalizeJson(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return '[' + value.map((item) => canonicalizeJson(item)).join(',') + ']';
  }
  const obj = value as Record<string, unknown>;
  const sortedKeys = Object.keys(obj).sort();
  return (
    '{' +
    sortedKeys
      .map((key) => JSON.stringify(key) + ':' + canonicalizeJson(obj[key]))
      .join(',') +
    '}'
  );
}

/**
 * Computes deterministic SHA-256 hash across all nested properties of a schema object.
 */
export function computeCanonicalSchemaHash(value: unknown): string {
  const canonical = canonicalizeJson(value);
  return createHash('sha256').update(canonical, 'utf8').digest('hex');
}

/**
 * Resolves and loads the pinnedBackendSchemas.json artifact file from disk.
 */
export function loadPinnedContractArtifact(): {
  openapi: string;
  info: Record<string, unknown>;
  _metadata: {
    contractVersion: string;
    backendSourceCommit: string;
    canonicalSchemaHash: string;
    pinnedDate: string;
  };
  endpoints: Record<string, PinnedEndpointDef>;
  schemas: Record<string, PinnedSchemaDef>;
} {
  const candidatePaths = [
    path.resolve(process.cwd(), '__tests__/contracts/pinnedBackendSchemas.json'),
  ];

  for (const candidate of candidatePaths) {
    if (fs.existsSync(candidate)) {
      const raw = fs.readFileSync(candidate, 'utf8');
      return JSON.parse(raw);
    }
  }

  throw new Error(
    `Cannot find pinnedBackendSchemas.json in candidate locations:\n${candidatePaths.join('\n')}`
  );
}

// Load authoritative artifact directly from JSON
export const PINNED_BACKEND_CONTRACT = loadPinnedContractArtifact();
export const PINNED_BACKEND_SCHEMAS = PINNED_BACKEND_CONTRACT.schemas;
export const PINNED_BACKEND_ENDPOINTS = PINNED_BACKEND_CONTRACT.endpoints;
export const PINNED_BACKEND_CONTRACT_METADATA = PINNED_BACKEND_CONTRACT._metadata;

/**
 * Validates any JSON data object against a pinned backend schema definition.
 * Throws a descriptive Error if the data violates contract constraints.
 */
export function validateAgainstPinnedSchema(
  data: unknown,
  schemaName: string
): { isValid: boolean; errors: string[] } {
  const schema = PINNED_BACKEND_SCHEMAS[schemaName];
  if (!schema) {
    throw new Error(`Schema '${schemaName}' not found in pinned contract artifact`);
  }

  const errors: string[] = [];

  if (typeof data !== 'object' || data === null) {
    errors.push(`Expected object for ${schemaName}, received ${typeof data}`);
    return { isValid: false, errors };
  }

  const record = data as Record<string, unknown>;

  // 1. Check required fields
  for (const requiredField of schema.required) {
    const val = record[requiredField];
    const propDef = schema.properties[requiredField];
    if (val === undefined) {
      errors.push(`Missing required field: '${requiredField}' in ${schemaName}`);
    } else if (val === null && !propDef?.nullable) {
      errors.push(`Field '${requiredField}' cannot be null in ${schemaName}`);
    }
  }

  // 2. Check property types & constraints
  for (const [propName, propDef] of Object.entries(schema.properties)) {
    const val = record[propName];
    if (val === undefined) {
      continue; // Optional field omitted
    }

    if (val === null) {
      if (!propDef.nullable) {
        errors.push(`Field '${propName}' is not nullable in ${schemaName}`);
      }
      continue;
    }

    switch (propDef.type) {
      case 'string':
        if (typeof val !== 'string') {
          errors.push(`Field '${propName}' must be a string, got ${typeof val}`);
        } else {
          if (propDef.enum && !propDef.enum.includes(val)) {
            errors.push(
              `Field '${propName}' value '${val}' is not in allowed enum: [${propDef.enum.join(', ')}]`
            );
          }
          if (propDef.format === 'date-time' && Number.isNaN(Date.parse(val))) {
            errors.push(`Field '${propName}' is not a valid ISO date-time string: '${val}'`);
          }
        }
        break;

      case 'number':
        if (typeof val !== 'number' || Number.isNaN(val)) {
          errors.push(`Field '${propName}' must be a valid number, got ${typeof val}`);
        }
        break;

      case 'integer':
        if (typeof val !== 'number' || !Number.isInteger(val)) {
          errors.push(`Field '${propName}' must be an integer, got ${typeof val}`);
        } else if (propDef.minimum !== undefined && val < propDef.minimum) {
          errors.push(`Field '${propName}' must be >= ${propDef.minimum}, got ${val}`);
        }
        break;

      case 'boolean':
        if (typeof val !== 'boolean') {
          errors.push(`Field '${propName}' must be a boolean, got ${typeof val}`);
        }
        break;

      case 'array':
        if (!Array.isArray(val)) {
          errors.push(`Field '${propName}' must be an array, got ${typeof val}`);
        } else if (propDef.items?.$ref) {
          const itemSchemaName = propDef.items.$ref;
          val.forEach((item, index) => {
            const itemValidation = validateAgainstPinnedSchema(item, itemSchemaName);
            if (!itemValidation.isValid) {
              errors.push(
                ...itemValidation.errors.map(
                  (err) => `${propName}[${index}]: ${err}`
                )
              );
            }
          });
        }
        break;

      case 'object':
        if (typeof val !== 'object' || Array.isArray(val)) {
          errors.push(`Field '${propName}' must be an object, got ${typeof val}`);
        }
        break;
    }
  }

  return { isValid: errors.length === 0, errors };
}

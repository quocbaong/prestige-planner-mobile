export const DTO_SOURCES: Record<string, string>;
type SourceProperty = { type: string; format?: string; items?: { type?: string; $ref?: string } };
type SourceSchemas = Record<string, { required: string[]; properties: Record<string, SourceProperty> }>;
type ReadSource = (file: string, encoding: 'utf8') => string;
export function readJavaFields(source: string): Record<string, string>;
export function javaTypeShape(javaType: string): SourceProperty;
export function deriveSourceSchemas<T extends SourceSchemas>(templates: T, backendRoot: string, readSource?: ReadSource): T;
export function verifyBackendSchemas(schemas: SourceSchemas, backendRoot: string, readSource?: ReadSource): void;

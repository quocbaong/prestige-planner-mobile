import fs from 'node:fs';
import path from 'node:path';

// This is a deliberately bounded DTO reader, not a general Java/OpenAPI parser.
export const DTO_SOURCES = {
  TicketSelectionRequest: 'order-service/src/main/java/com/prestigeplanner/order/dto/request/TicketSelectionRequest.java',
  RegisterEventRequest: 'order-service/src/main/java/com/prestigeplanner/order/dto/request/RegisterEventRequest.java',
  OrderTicketItemResponse: 'order-service/src/main/java/com/prestigeplanner/order/dto/response/OrderTicketItemResponse.java',
  RegistrationDetailResponse: 'order-service/src/main/java/com/prestigeplanner/order/dto/response/RegistrationDetailResponse.java',
  PaymentAuthorizationResponse: 'order-service/src/main/java/com/prestigeplanner/order/dto/response/PaymentAuthorizationResponse.java',
  TokenRefreshResponse: 'auth-service/src/main/java/com/prestigeplanner/auth/dto/response/AuthResponse.java',
};

export function readJavaFields(source) {
  const clean = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
  if (/\b(?:extends|record)\b/.test(clean) || /@Json\w+/.test(clean)) {
    throw new Error('Unsupported DTO inheritance/record/Jackson customization; export the backend OpenAPI contract instead.');
  }
  const fields = {};
  const declarations = clean.match(/\bprivate\s+[^;{}]+;/g) ?? [];
  for (const declaration of declarations) {
    if (/\bstatic\b/.test(declaration)) continue;
    const match = /^private\s+([\w.]+(?:\s*<\s*[\w.]+\s*>)?)\s+([\w\s,]+);$/.exec(declaration.trim());
    if (!match) throw new Error(`Unsupported Java DTO field: ${declaration.trim()}`);
    for (const name of match[2].split(',').map((value) => value.trim())) {
      if (!/^\w+$/.test(name) || Object.hasOwn(fields, name)) throw new Error(`Invalid/duplicate Java field: ${name}`);
      fields[name] = match[1].replace(/\s/g, '');
    }
  }
  if (!Object.keys(fields).length) throw new Error('No supported instance fields found in Java DTO.');
  return fields;
}

export function javaTypeShape(javaType) {
  const type = javaType.replace(/\b(?:java\.lang\.|java\.util\.|java\.time\.|java\.math\.)/g, '');
  const list = /^List<(.+)>$/.exec(type);
  if (list) {
    const item = list[1];
    if (!Object.hasOwn(DTO_SOURCES, item)) throw new Error(`Unsupported Java collection element: ${item}`);
    return { type: 'array', items: { $ref: item } };
  }
  switch (type) {
    case 'String': return { type: 'string' };
    case 'UUID': return { type: 'string', format: 'uuid' };
    case 'Instant': return { type: 'string', format: 'date-time' };
    case 'Long': case 'Integer': case 'long': case 'int': return { type: 'integer' };
    case 'BigDecimal': case 'Double': case 'Float': case 'double': case 'float': return { type: 'number' };
    case 'Boolean': case 'boolean': return { type: 'boolean' };
    // AuthResponse.user is a nullable profile; nested profile validation is separate.
    case 'UserResponse': return { type: 'object' };
    default: throw new Error(`Unsupported Java DTO type: ${javaType}`);
  }
}

function loadFields(backendRoot, relativePath, readSource) {
  const file = path.resolve(backendRoot, relativePath);
  try {
    return readJavaFields(readSource(file, 'utf8'));
  } catch (error) {
    throw new Error(`Backend contract source unavailable or unsupported: ${file}: ${error.message}`);
  }
}

// Generate wire types from source; business required/enum constraints remain reviewed overlays.
export function deriveSourceSchemas(templates, backendRoot, readSource = fs.readFileSync) {
  const schemas = structuredClone(templates);
  for (const [name, relativePath] of Object.entries(DTO_SOURCES)) {
    const fields = loadFields(backendRoot, relativePath, readSource);
    const template = schemas[name];
    if (!template) throw new Error(`Missing schema template: ${name}`);
    const properties = {};
    for (const [field, javaType] of Object.entries(fields)) {
      const shape = javaTypeShape(javaType);
      const overlay = { ...template.properties[field] };
      delete overlay.type;
      delete overlay.format;
      delete overlay.items;
      properties[field] = { ...overlay, ...shape };
    }
    for (const field of template.required) {
      if (!Object.hasOwn(fields, field)) throw new Error(`${name}.${field}: required field removed from backend`);
    }
    schemas[name].properties = properties;
  }
  return schemas;
}

export function verifyBackendSchemas(schemas, backendRoot, readSource = fs.readFileSync) {
  for (const [name, relativePath] of Object.entries(DTO_SOURCES)) {
    const fields = loadFields(backendRoot, relativePath, readSource);
    const schema = schemas[name];
    if (!schema) throw new Error(`Missing pinned schema: ${name}`);
    const sourceNames = Object.keys(fields).sort();
    const pinnedNames = Object.keys(schema.properties).sort();
    if (JSON.stringify(sourceNames) !== JSON.stringify(pinnedNames)) {
      throw new Error(`${name}: field set differs; backend=${sourceNames.join(',')}; pinned=${pinnedNames.join(',')}`);
    }
    for (const [field, javaType] of Object.entries(fields)) {
      const expected = javaTypeShape(javaType);
      const pinned = schema.properties[field];
      const actual = { type: pinned.type };
      if (pinned.format && pinned.format !== 'email') actual.format = pinned.format;
      if (pinned.items) actual.items = pinned.items;
      if (JSON.stringify(expected) !== JSON.stringify(actual)) {
        throw new Error(`${name}.${field}: backend ${javaType} maps to ${JSON.stringify(expected)}, pinned ${JSON.stringify(actual)}`);
      }
    }
  }
}

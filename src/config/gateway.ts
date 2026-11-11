const API_PREFIX = '/api/v1';

const SERVICE_HOST_PATTERN = /(?:^|[-.])(auth|user|event|ticket|order|payment|marketplace|notification|chat|ai|gateway)-service(?:$|[-.])/i;
const LEGACY_HOST_PATTERN = /legacy/i;
const INFRASTRUCTURE_HOST_PATTERN = /(?:^|[-.])(postgres(?:ql)?|redis|kafka|database|db)(?:$|[-.])/i;
const BLOCKED_PORTS = new Set(['5432', '5433', '6379', '8081', '8082', '8083', '8084', '8085', '8086', '8087', '8088', '8089', '8092', '8099', '9092']);

function getGatewayBaseUrl(): string {
  const configuredUrl = process.env.EXPO_PUBLIC_GATEWAY_URL?.trim();

  if (!configuredUrl) {
    throw new Error('Gateway configuration missing: set EXPO_PUBLIC_GATEWAY_URL.');
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(configuredUrl);
  } catch {
    throw new Error('Gateway configuration invalid: EXPO_PUBLIC_GATEWAY_URL must be an absolute HTTP(S) URL.');
  }

  if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
    throw new Error('Gateway configuration invalid: only HTTP(S) Gateway URLs are allowed.');
  }

  if (parsedUrl.username || parsedUrl.password || parsedUrl.search || parsedUrl.hash) {
    throw new Error('Gateway configuration invalid: credentials, query strings and fragments are not allowed.');
  }

  if (BLOCKED_PORTS.has(parsedUrl.port)) {
    throw new Error('Gateway configuration invalid: service ports are not allowed.');
  }

  if (
    SERVICE_HOST_PATTERN.test(parsedUrl.hostname) ||
    LEGACY_HOST_PATTERN.test(parsedUrl.hostname) ||
    INFRASTRUCTURE_HOST_PATTERN.test(parsedUrl.hostname)
  ) {
    throw new Error('Gateway configuration invalid: the URL must point to the public Gateway.');
  }

  const path = parsedUrl.pathname.replace(/\/+$/, '');
  if (path !== '' && path !== API_PREFIX) {
    throw new Error(`Gateway configuration invalid: path must be empty or ${API_PREFIX}.`);
  }

  parsedUrl.pathname = API_PREFIX;
  parsedUrl.search = '';
  parsedUrl.hash = '';
  return parsedUrl.toString().replace(/\/$/, '');
}

export const GATEWAY_BASE_URL = getGatewayBaseUrl();
export const GATEWAY_ORIGIN = new URL(GATEWAY_BASE_URL).origin;

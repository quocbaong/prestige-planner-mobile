import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const projectRoot = process.cwd();
const runtimeRoots = ['app', 'src'];
const configFiles = ['app.json', 'package.json', 'tsconfig.json', 'eslint.config.js', 'expo-env.d.ts', '.env.example'];
const forbiddenFeatureSegments = new Set([
  'ai',
  'auth',
  'chat',
  'checkout',
  'deep-link',
  'event',
  'events',
  'marketplace',
  'notification',
  'notifications',
  'offline',
  'payment',
  'profile',
  'qr',
  'registration',
  'ticket',
  'tickets',
  'wallet',
]);

const violations = [];

function addViolation(message) {
  violations.push(message);
}

function collectFiles(relativePath) {
  const absolutePath = path.join(projectRoot, relativePath);
  if (!fs.existsSync(absolutePath)) return [];
  const stats = fs.statSync(absolutePath);
  if (stats.isFile()) return [absolutePath];

  return fs.readdirSync(absolutePath, { withFileTypes: true }).flatMap((entry) => {
    const entryPath = path.join(absolutePath, entry.name);
    return entry.isDirectory() ? collectFiles(path.relative(projectRoot, entryPath)) : [entryPath];
  });
}

const scannedFiles = [
  ...runtimeRoots.flatMap(collectFiles),
  ...configFiles.map((file) => path.join(projectRoot, file)).filter((file) => fs.existsSync(file)),
];

for (const directory of ['android', 'ios']) {
  if (fs.existsSync(path.join(projectRoot, directory))) {
    addViolation(`Generated native directory is not allowed: ${directory}/`);
  }
}

for (const file of [...runtimeRoots.flatMap(collectFiles)]) {
  const relativeSegments = path.relative(projectRoot, file).split(path.sep).map((segment) => segment.toLowerCase());
  if (relativeSegments.some((segment) => forbiddenFeatureSegments.has(segment.replace(/\.[^.]+$/, '')))) {
    addViolation(`Mobile business feature directory/file is not allowed: ${path.relative(projectRoot, file)}`);
  }
}

const sourceFiles = scannedFiles.filter((file) => /\.(?:[cm]?js|tsx?|json|env\.example)$/.test(file));
const sourceText = sourceFiles.map((file) => fs.readFileSync(file, 'utf8')).join('\n');
const sourceOnlyText = scannedFiles
  .filter((file) => /\.(?:[cm]?js|tsx?)$/.test(file))
  .map((file) => fs.readFileSync(file, 'utf8'))
  .join('\n');

const forbiddenPatterns = [
  { pattern: /localhost:8099|127\.0\.0\.1:8099/i, message: 'Legacy Monolith URL/port found' },
  { pattern: /(?:auth|user|event|ticket|order|payment|marketplace|notification|chat|ai)-service(?::\d+)?/i, message: 'Direct service hostname found' },
  { pattern: /(?:legacy[-.]?monolith|monolith)(?::\d+)?/i, message: 'Legacy Monolith reference found in runtime/config' },
  { pattern: /(?:^|[^\w])(?:localhost|127\.0\.0\.1|0\.0\.0\.0):80(?:81|82|83|84|85|86|87|88|89)|(?:^|[^\w])(?:localhost|127\.0\.0\.1|0\.0\.0\.0):8099/i, message: 'Direct service or Legacy Monolith port found' },
  { pattern: /\b(?:jdbc|postgres(?:ql)?|redis|rediss|kafka):/i, message: 'Database/message-broker connection string found' },
  { pattern: /\b(?:DATABASE_URL|POSTGRES(?:QL)?_URL|REDIS_URL|KAFKA_BROKERS|JWT_SECRET|STRIPE_SECRET|PAYMENT_SECRET|QR_SECRET|AWS_SECRET_ACCESS_KEY|SMTP_PASSWORD|SENDGRID_API_KEY|INTERNAL_SERVICE_TOKEN)\b/i, message: 'Backend/payment/QR secret pattern found' },
  { pattern: /EXPO_PUBLIC_[A-Z0-9_]*(?:SECRET|TOKEN|PASSWORD|CREDENTIAL|PRIVATE|SIGNING|KEY)/i, message: 'Secret-like EXPO_PUBLIC variable found' },
  { pattern: /\baxios(?:\.create)?\b|from\s+['"]axios['"]/i, message: 'Axios is not allowed in Phase 12' },
  { pattern: /\bfetch\s*\(/i, message: 'fetch() is not allowed in Phase 12' },
];

for (const { pattern, message } of forbiddenPatterns) {
  if (pattern.test(sourceText)) addViolation(message);
}

const backendUrlMatches = sourceOnlyText.match(/https?:\/\/[^'"`\s)]+/gi) ?? [];
if (backendUrlMatches.length > 0) {
  addViolation(`Hard-coded backend URL found: ${backendUrlMatches.join(', ')}`);
}

const environmentReferences = [...sourceText.matchAll(/process\.env\.([A-Z0-9_]+)/g)].map((match) => match[1]);
const uniqueEnvironmentReferences = [...new Set(environmentReferences)];
if (uniqueEnvironmentReferences.some((name) => name !== 'EXPO_PUBLIC_GATEWAY_URL')) {
  addViolation(`Unexpected environment variable reference(s): ${uniqueEnvironmentReferences.filter((name) => name !== 'EXPO_PUBLIC_GATEWAY_URL').join(', ')}`);
}
if (uniqueEnvironmentReferences.filter((name) => name === 'EXPO_PUBLIC_GATEWAY_URL').length === 0) {
  addViolation('EXPO_PUBLIC_GATEWAY_URL is not referenced by runtime configuration.');
}

if (environmentReferences.filter((name) => name === 'EXPO_PUBLIC_GATEWAY_URL').length !== 1) {
  addViolation('EXPO_PUBLIC_GATEWAY_URL must be read exactly once by runtime configuration.');
}
if (!sourceText.includes('EXPO_PUBLIC_GATEWAY_URL=http://localhost:8080')) {
  addViolation('The local Gateway example must define EXPO_PUBLIC_GATEWAY_URL.');
}

if (violations.length > 0) {
  console.error('Phase 12 boundary check FAILED');
  for (const violation of violations) console.error(`- ${violation}`);
  process.exitCode = 1;
} else {
  console.log('Phase 12 boundary check PASS');
}

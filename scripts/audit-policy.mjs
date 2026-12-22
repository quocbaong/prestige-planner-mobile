import { spawnSync } from 'node:child_process';

// Each approval names the one package it covers. Critical advisories are never approved.
// The remaining fixes need Expo SDK 58 (the app is on SDK 54), so they wait for that upgrade.
const approvedAdvisories = new Map([
  ['GHSA-w3rx-r6r6-pgpr', 'image-size'],
  ['GHSA-5p2g-fcmc-qvqq', 'image-size'],
  // Reached through expo-router -> query-string@7. The fix is 0.5.x, which is ESM-only while
  // query-string@7 uses require(). Worst case is a malformed deep link stalling the app on the
  // device that opened it.
  ['GHSA-qr28-fpjm-wq7f', 'decode-uri-component'],
  ['GHSA-vcc3-ghjq-m6fr', 'decode-uri-component'],
  // Reached through react-native-svg -> css-select@5 -> css-what@6. The fix is 8.1.0, which is
  // ESM-only while css-select@5 uses require(); the app renders only trusted icons and QR SVGs.
  ['GHSA-2xp8-p559-r942', 'css-what'],
  ['GHSA-4x64-245j-54h4', 'css-what'],
  ['GHSA-9j36-46c5-8qff', 'css-what'],
  // Build-time Expo CLI and config-plugin tooling only; never bundled into the app and never
  // given untrusted input.
  ['GHSA-3g3m-2fjr-6pw4', 'glob'],
  ['GHSA-g3hv-75wg-m249', 'minimatch'],
  ['GHSA-qxr8-q827-836c', 'glob'],
  ['GHSA-c859-jr93-m5j4', 'minimatch'],
  ['GHSA-rwwr-mcmf-whxp', 'plist'],
  // tar comes only from @expo/cli (tar@^7.5.2), which unpacks templates and prebuild archives
  // on the developer or CI machine; the app never ships it. Every fix is in tar 8, outside the
  // range @expo/cli@54 accepts, so these wait for the SDK 58 upgrade with the others.
  ...[
    'GHSA-25mm-r35j-6hgm', 'GHSA-3wwj-8j6r-q339', 'GHSA-4pf9-5fpx-xmr6', 'GHSA-6wwr-g865-f46r',
    'GHSA-72fp-85cc-g945', 'GHSA-7c32-79xj-j3jp', 'GHSA-98v3-7xjr-fg83', 'GHSA-9hmx-4f52-v64x',
    'GHSA-ffhw-4r4q-5cwv', 'GHSA-gvrf-jx37-rjv5', 'GHSA-hqgx-p3r3-2cfg', 'GHSA-jmj2-9c5q-vw73',
    'GHSA-mhqm-9wj8-w7r4', 'GHSA-mpg7-vg3p-wc3m', 'GHSA-p96f-8xj2-g85p', 'GHSA-ph3c-p786-j4rp',
    'GHSA-qv2w-fc3h-pm27', 'GHSA-rgjp-p5j7-w36x', 'GHSA-wpwg-r92p-fjjh', 'GHSA-xm6h-2993-3ch9',
    'GHSA-343g-5v7x-x325', 'GHSA-5qxq-cgm8-6j7r', 'GHSA-9239-v992-p74f',
  ].map((id) => [id, 'tar']),
]);

// Windows cannot spawn npm.cmd without a shell (Node rejects it with EINVAL); the command is a
// fixed string, so the shell sees no outside input.
const audit = process.platform === 'win32'
  ? spawnSync('npm.cmd audit --omit=dev --json', { cwd: process.cwd(), encoding: 'utf8', shell: true })
  : spawnSync('npm', ['audit', '--omit=dev', '--json'], { cwd: process.cwd(), encoding: 'utf8' });

if (audit.error || audit.status === null) {
  console.error(`Mobile audit policy BLOCKED: npm audit could not execute (${audit.error?.code ?? 'NO_EXIT_STATUS'}).`);
  process.exit(1);
}

let report;
try {
  report = JSON.parse(audit.stdout || '{}');
} catch {
  console.error('Mobile audit policy FAILED: npm audit did not return JSON.');
  process.exit(1);
}

const findings = [];
for (const [packageName, vulnerability] of Object.entries(report.vulnerabilities ?? {})) {
  for (const via of vulnerability.via ?? []) {
    if (typeof via !== 'object' || via === null) continue;
    const advisory = String(via.url ?? '').match(/GHSA-[a-z0-9-]+/i)?.[0];
    findings.push({
      packageName,
      severity: String(via.severity ?? vulnerability.severity ?? '').toLowerCase(),
      advisory,
      title: via.title ?? 'unknown advisory',
    });
  }
}

const rejected = findings.filter(({ packageName, severity, advisory }) =>
  severity === 'critical' ||
  !advisory ||
  approvedAdvisories.get(advisory) !== packageName
);

if (rejected.length > 0) {
  console.error('Mobile audit policy FAILED: an unapproved production advisory was found.');
  for (const finding of rejected) {
    console.error(`- ${finding.advisory ?? 'NO_GHSA'} ${finding.packageName} ${finding.severity}: ${finding.title}`);
  }
  process.exit(1);
}

if (audit.status !== 0 && findings.length === 0) {
  console.error('Mobile audit policy BLOCKED: npm audit returned a non-zero status without advisory JSON.');
  process.exit(1);
}

const observed = [...new Set(findings.map(({ advisory }) => advisory).filter(Boolean))].sort();
console.log(`Mobile audit policy PASS; approved advisories observed: ${observed.join(', ') || 'none'}`);

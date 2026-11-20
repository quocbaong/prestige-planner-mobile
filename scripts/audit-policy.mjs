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
  // Build-time Expo CLI and config-plugin tooling only; never bundled into the app and never
  // given untrusted input.
  ['GHSA-3g3m-2fjr-6pw4', 'glob'],
  ['GHSA-g3hv-75wg-m249', 'minimatch'],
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

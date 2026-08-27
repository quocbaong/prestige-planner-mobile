import { spawnSync } from 'node:child_process';

const allowedAdvisories = new Set([
  'GHSA-w3rx-r6r6-pgpr',
  'GHSA-5p2g-fcmc-qvqq',
]);

const npmCommand = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const audit = spawnSync(npmCommand, ['audit', '--omit=dev', '--json'], {
  cwd: process.cwd(),
  encoding: 'utf8',
});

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
  !allowedAdvisories.has(advisory) ||
  packageName !== 'image-size'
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
console.log(`Mobile audit policy PASS; approved image-size advisories observed: ${observed.join(', ') || 'none'}`);

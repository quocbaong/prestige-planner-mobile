/**
 * Universal Contract Test Runner for Prestige Planner Mobile
 * 
 * Bypasses Windows libuv `uv_os_get_passwd ENOMEM` by compiling TypeScript
 * tests into ESM in-process via esbuild and executing directly with native Node.js.
 */

import { buildSync } from 'esbuild';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { unlinkSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import process from 'node:process';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const testEntry = resolve(__dirname, '../__tests__/contracts/verify-contracts.test.ts');
const tempOutputFile = resolve(__dirname, `../__tests__/contracts/.tmp-verify-${Date.now()}.mjs`);

try {
  buildSync({
    entryPoints: [testEntry],
    outfile: tempOutputFile,
    bundle: true,
    platform: 'node',
    format: 'esm',
    packages: 'external',
    target: 'node20',
  });

  const fileUrl = pathToFileURL(tempOutputFile).href;
  await import(fileUrl);
} catch (error) {
  console.error('\n❌ CONTRACT VERIFICATION SUITE FAILED:');
  console.error(error);
  process.exitCode = 1;
} finally {
  try {
    unlinkSync(tempOutputFile);
  } catch {}
}


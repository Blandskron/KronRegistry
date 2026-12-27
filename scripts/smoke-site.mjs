#!/usr/bin/env node
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runStaticSmokeCheck } from '../src/application/smoke-checker.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

async function main() {
  const jsonMode = process.argv.includes('--json');
  const result = await runStaticSmokeCheck(rootDir);

  if (jsonMode) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    console.log(
      `Static Pages smoke check: ${result.ok ? 'PASS' : 'FAIL'} (${result.checked} endpoint(s) verified)`,
    );
    if (result.errors.length > 0) {
      for (const error of result.errors) {
        console.error(`  [ERROR] ${error}`);
      }
    }
  }

  if (!result.ok) {
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(`Smoke check failed: ${error.message}`);
  process.exitCode = 1;
});

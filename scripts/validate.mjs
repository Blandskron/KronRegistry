#!/usr/bin/env node
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateRegistry } from '../src/application/registry-validator.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

async function main() {
  const args = new Set(process.argv.slice(2));
  const jsonMode = args.has('--json');
  const strictMode = args.has('--strict');
  const checkParity = !args.has('--skip-parity');

  const report = await validateRegistry(rootDir, { checkParity });
  const passed = report.ok && (!strictMode || report.warnings.length === 0);

  if (jsonMode) {
    console.log(
      JSON.stringify(
        {
          ...report,
          ok: passed,
          strictMode,
          checkParity,
        },
        null,
        2,
      ),
    );
  } else {
    console.log(
      `KronRegistry validation: ${passed ? 'PASS' : 'FAIL'} (${report.stats.components} components, ${report.stats.blueprints} blueprints, ${report.stats.categories} categories, ${report.stats.capabilities} taxonomy capabilities)`,
    );
    if (report.warnings.length > 0) {
      console.log(`Warnings (${report.warnings.length}):`);
      for (const warning of report.warnings) {
        console.log(`  [WARN] ${warning}`);
      }
    }
    if (report.errors.length > 0) {
      console.error(`Errors (${report.errors.length}):`);
      for (const error of report.errors) {
        console.error(`  [ERROR] ${error}`);
      }
    }
  }

  if (!passed) {
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(`Validation crashed: ${error.message}`);
  process.exitCode = 1;
});

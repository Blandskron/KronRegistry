#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runConformanceSuite } from '../src/application/conformance.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

function parseArgs(argv) {
  let targetRoot = null;
  let targetUrl = null;
  let publicKeyFile = null;
  let jsonMode = false;
  let help = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = () => {
      if (i + 1 >= argv.length) throw new Error(`Missing value for option ${arg}`);
      i += 1;
      return argv[i];
    };
    if (arg === '--help' || arg === '-h') help = true;
    else if (arg === '--json') jsonMode = true;
    else if (arg === '--root') targetRoot = next();
    else if (arg === '--url') targetUrl = next();
    else if (arg === '--public-key') publicKeyFile = next();
    else if (arg.startsWith('--')) throw new Error(`Unknown option: ${arg}`);
    else if (!targetUrl && /^https?:\/\//i.test(arg)) targetUrl = arg;
    else if (!targetRoot) targetRoot = arg;
  }

  return { targetRoot, targetUrl, publicKeyFile, jsonMode, help };
}

export async function runConformanceCli(argv = []) {
  const opts = parseArgs(argv);
  if (opts.help) {
    console.log(
      'Usage: kronregistry conformance [--root <dir> | --url <https-url>] [--public-key <pem>] [--json]',
    );
    return;
  }

  const target = opts.targetUrl
    ? { url: opts.targetUrl }
    : { rootDir: opts.targetRoot ?? rootDir };
  const publicKeyPem = opts.publicKeyFile ? await fs.readFile(path.resolve(opts.publicKeyFile), 'utf8') : undefined;

  const report = await runConformanceSuite(rootDir, target, {
    ...(publicKeyPem ? { publicKeyPem } : {}),
  });

  if (opts.jsonMode) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(
      `KronRegistry Specification v${report.specVersion} Conformance: ${report.conformanceLevel.toUpperCase()} (${report.summary.passed}/${report.summary.total} checks passed)`,
    );
    for (const check of report.checks) {
      console.log(`  [${check.passed ? 'PASS' : 'FAIL'}] ${check.id} (${check.tier}): ${check.message}`);
    }
  }

  if (!report.passed) {
    process.exitCode = 1;
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  runConformanceCli(process.argv.slice(2)).catch((error) => {
    console.error(`Conformance check failed: ${error.message}`);
    process.exitCode = 1;
  });
}

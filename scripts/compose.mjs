#!/usr/bin/env node
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveRegistryCapabilities } from '../src/application/capability-solver.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

function parseArgs(argv) {
  const capabilities = [];
  let license;
  let platform;
  let protocol;
  let runtime;
  let maxMemoryMb;
  let hasDigest;
  let externalAudit;
  let includeLockfile = true;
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
    else if (arg === '--capability' || arg === '-c') capabilities.push(next());
    else if (arg === '--license') license = next();
    else if (arg === '--platform') platform = next();
    else if (arg === '--protocol') protocol = next();
    else if (arg === '--runtime') runtime = next();
    else if (arg === '--max-memory-mb') maxMemoryMb = Number.parseInt(next(), 10);
    else if (arg === '--has-digest') hasDigest = true;
    else if (arg === '--external-audit') externalAudit = true;
    else if (arg === '--no-lock') includeLockfile = false;
    else if (arg === '--lock') includeLockfile = true;
    else if (arg.startsWith('--')) throw new Error(`Unknown option: ${arg}`);
    else capabilities.push(arg);
  }

  return {
    capabilities,
    license,
    platform,
    protocol,
    runtime,
    maxMemoryMb,
    hasDigest,
    externalAudit,
    includeLockfile,
    jsonMode,
    help,
  };
}

function printHelp() {
  console.log(`Usage: kronregistry compose --capability <id> [--capability <id2> ...] [options]

Options:
  -c, --capability <id>   Required capability ID (repeatable)
  --license <spdx>        SPDX license constraint (e.g., Apache-2.0)
  --platform <arch>       Platform constraint (e.g., linux/arm64)
  --protocol <name>       Protocol constraint
  --runtime <name>        Runtime constraint
  --max-memory-mb <mb>    Maximum recommended memory in MB
  --has-digest            Require verified SHA-256/SHA-512 artifact digest
  --external-audit        Require verified independent external security audit
  --lock / --no-lock      Include deterministic PURL/SHA-256 lockfile (default: --lock)
  --json                  Machine-readable JSON output`);
}

export async function runComposeCli(argv) {
  const opts = parseArgs(argv);
  if (opts.help) {
    printHelp();
    return;
  }
  if (opts.capabilities.length === 0) {
    throw new Error('At least one capability ID is required (e.g., kronregistry compose --capability identity.oidc.provider --json)');
  }

  const plan = await resolveRegistryCapabilities(rootDir, opts.capabilities, {
    license: opts.license,
    platform: opts.platform,
    protocol: opts.protocol,
    runtime: opts.runtime,
    maxMemoryMb: opts.maxMemoryMb,
    hasDigest: opts.hasDigest,
    externalAudit: opts.externalAudit,
    includeLockfile: opts.includeLockfile,
  });

  if (opts.jsonMode) {
    console.log(JSON.stringify(plan, null, 2));
  } else {
    console.log(`Capability composition: ${plan.ok ? 'OK' : 'CONFLICT'} (${plan.slotPlan.length} requirement(s))`);
    for (const slot of plan.slotPlan) {
      if (slot.selected) {
        console.log(`  - ${slot.capability} -> ${slot.selected.id}@${slot.selected.latest} [evidenceScore=${slot.selected.evidenceScore}]`);
      } else {
        console.log(`  - ${slot.capability} -> UNSATISFIED`);
      }
    }
    if (plan.lockfile) {
      console.log(`Lockfile integrity: ${plan.lockfile.integrity}`);
    }
  }

  if (!plan.ok) {
    process.exitCode = 1;
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  runComposeCli(process.argv.slice(2)).catch((error) => {
    console.error(`Compose failed: ${error.message}`);
    process.exitCode = 1;
  });
}

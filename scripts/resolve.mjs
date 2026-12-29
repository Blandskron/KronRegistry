#!/usr/bin/env node
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveRegistryStack } from '../src/application/resolver.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

function parseArgs(argv) {
  const specs = [];
  let includeOptional = false;
  let strictInstallable = false;
  let jsonMode = false;
  let help = false;

  for (const arg of argv) {
    if (arg === '--help' || arg === '-h') help = true;
    else if (arg === '--include-optional') includeOptional = true;
    else if (arg === '--strict-installable') strictInstallable = true;
    else if (arg === '--json') jsonMode = true;
    else if (arg.startsWith('--')) throw new Error(`Unknown option: ${arg}`);
    else specs.push(arg);
  }

  return { specs, includeOptional, strictInstallable, jsonMode, help };
}

function printHelp() {
  console.log(`Usage: npm run resolve -- <component[@range]> [component2[@range] ...] [options]

Options:
  --include-optional      Also resolve optional component dependencies
  --strict-installable    Treat non-installable components as resolution conflicts
  --json                  Machine-readable JSON output conforming to resolution-plan.schema.json`);
}

export async function runResolveCli(argv) {
  const { specs, includeOptional, strictInstallable, jsonMode, help } = parseArgs(argv);
  if (help) {
    printHelp();
    return;
  }

  const plan = await resolveRegistryStack(rootDir, specs, {
    includeOptional,
    strictInstallable,
  });

  if (jsonMode) {
    console.log(JSON.stringify(plan, null, 2));
  } else {
    console.log(
      `KronRegistry resolution: ${plan.ok ? 'OK' : 'CONFLICT'} (${plan.installOrder.length} component(s), ${plan.conflicts.length} conflict(s), ${plan.warnings.length} warning(s))`,
    );
    if (plan.installOrder.length > 0) {
      console.log('Install order:');
      for (const item of plan.installOrder) {
        const version = item.resolvedVersion ?? 'unreleased';
        console.log(
          `  - ${item.id} (${version}) [${item.reason}, ${item.lifecycle}, ${item.installable ? 'installable' : 'not-installable'}]`,
        );
      }
    }
    if (plan.optionalSuggestions.length > 0) {
      console.log('Optional integrations:');
      for (const suggestion of plan.optionalSuggestions) {
        console.log(
          `  - ${suggestion.from} -> ${suggestion.componentId} (${suggestion.versionRange ?? 'any'}): ${suggestion.purpose}`,
        );
      }
    }
    if (plan.conflicts.length > 0) {
      console.error('Conflicts:');
      for (const conflict of plan.conflicts) {
        console.error(`  [${conflict.code}] ${conflict.message}`);
      }
    }
    if (plan.warnings.length > 0) {
      console.log('Warnings:');
      for (const warning of plan.warnings) {
        console.log(`  [${warning.code}] ${warning.message}`);
      }
    }
  }

  if (!plan.ok) {
    process.exitCode = 1;
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  runResolveCli(process.argv.slice(2)).catch((error) => {
    console.error(`Resolution failed: ${error.message}`);
    process.exitCode = 1;
  });
}

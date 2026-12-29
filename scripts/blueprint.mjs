#!/usr/bin/env node
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveRegistryBlueprint } from '../src/application/blueprint-resolver.mjs';
import { createRegistryPaths } from '../src/config/paths.mjs';
import { readJson } from '../src/io/json-store.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

function parseArgs(argv) {
  let blueprintId = null;
  let listMode = false;
  let includeOptional = false;
  let strictInstallable = true;
  let strictWiring = false;
  let includeLockfile = false;
  let jsonMode = false;
  let help = false;
  const slotOverrides = {};

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = () => {
      if (i + 1 >= argv.length) throw new Error(`Missing value for option ${arg}`);
      i += 1;
      return argv[i];
    };

    if (arg === '--help' || arg === '-h') help = true;
    else if (arg === '--list') listMode = true;
    else if (arg === '--include-optional') includeOptional = true;
    else if (arg === '--allow-unreleased') strictInstallable = false;
    else if (arg === '--strict-wiring') strictWiring = true;
    else if (arg === '--lock') includeLockfile = true;
    else if (arg === '--json') jsonMode = true;
    else if (arg === '--bind') {
      const expr = next();
      const eq = expr.indexOf('=');
      if (eq === -1) throw new Error(`Invalid --bind "${expr}" (expected slotId=componentId[@range])`);
      const slotId = expr.slice(0, eq).trim();
      const target = expr.slice(eq + 1).trim();
      if (!slotId || !target) throw new Error(`Invalid --bind "${expr}"`);
      slotOverrides[slotId] = target;
    } else if (arg.startsWith('--')) {
      throw new Error(`Unknown option: ${arg}`);
    } else if (!blueprintId) {
      blueprintId = arg;
    } else {
      throw new Error(`Unexpected extra argument: ${arg}`);
    }
  }

  return {
    blueprintId,
    listMode,
    includeOptional,
    strictInstallable,
    strictWiring,
    includeLockfile,
    jsonMode,
    help,
    slotOverrides,
  };
}

function printHelp() {
  console.log(`Usage: npm run blueprint -- [<blueprint-id>] [options]

Options:
  --list                           List all registered application blueprints
  --bind <slotId>=<comp[@range]>   Override a capability slot with a custom/third-party component
  --include-optional               Also bind and resolve optional slots
  --allow-unreleased               Warn instead of failing on non-installable overrides
  --json                           Machine-readable JSON output`);
}

export async function runBlueprintCli(argv) {
  const args = parseArgs(argv);
  if (args.help) {
    printHelp();
    return;
  }

  if (args.listMode || !args.blueprintId) {
    const paths = createRegistryPaths(rootDir);
    const blueprintsIndex = await readJson(paths.blueprintsFile);
    if (args.jsonMode) {
      console.log(JSON.stringify(blueprintsIndex, null, 2));
    } else {
      console.log(`Registered blueprints (${blueprintsIndex.blueprintCount}):`);
      for (const bp of blueprintsIndex.blueprints) {
        console.log(`  - ${bp.displayName} (${bp.id}) [${bp.maturity}, v${bp.version}]`);
        console.log(`    ${bp.summary}`);
        console.log(`    slots: ${bp.slots.map((s) => `${s.id}${s.required ? '' : ' (optional)'}`).join(', ')}`);
      }
    }
    return;
  }

  const evaluation = await resolveRegistryBlueprint(rootDir, args.blueprintId, {
    includeOptional: args.includeOptional,
    strictInstallable: args.strictInstallable,
    strictWiring: args.strictWiring,
    includeLockfile: args.includeLockfile,
    slotOverrides: args.slotOverrides,
  });

  if (args.jsonMode) {
    console.log(JSON.stringify(evaluation, null, 2));
  } else {
    console.log(
      `Blueprint "${evaluation.blueprintId}" (v${evaluation.version}, ${evaluation.maturity}): ${evaluation.ok ? 'OK' : 'CONFLICT'}`,
    );
    console.log('Slot bindings:');
    for (const slot of evaluation.slotBindings) {
      console.log(
        `  - ${slot.slotId} -> ${slot.componentId} (${slot.constraint ?? 'any'}) [${slot.source}, ${slot.satisfied ? 'satisfied' : 'UNSATISFIED'}]`,
      );
    }
    if (evaluation.resolution.installOrder.length > 0) {
      console.log('Install order:');
      for (const item of evaluation.resolution.installOrder) {
        console.log(`  - ${item.id} (${item.resolvedVersion ?? 'unreleased'}) [${item.lifecycle}]`);
      }
    }
    if (evaluation.conflicts.length > 0) {
      console.error('Conflicts:');
      for (const c of evaluation.conflicts) {
        console.error(`  [${c.code}] ${c.message}`);
      }
    }
  }

  if (!evaluation.ok) {
    process.exitCode = 1;
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  runBlueprintCli(process.argv.slice(2)).catch((error) => {
    console.error(`Blueprint evaluation failed: ${error.message}`);
    process.exitCode = 1;
  });
}

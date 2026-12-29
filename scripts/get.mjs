#!/usr/bin/env node
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { projectComponentView, VALID_COMPONENT_VIEWS } from '../src/application/component-view.mjs';
import { createRegistryPaths } from '../src/config/paths.mjs';
import { readJson } from '../src/io/json-store.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

function parseArgs(argv) {
  let componentId = null;
  let view = 'full';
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
    else if (arg === '--view') view = next();
    else if (arg.startsWith('--')) throw new Error(`Unknown option: ${arg}`);
    else if (!componentId) componentId = arg;
    else throw new Error(`Unexpected extra argument: ${arg}`);
  }

  return { componentId, view, jsonMode, help };
}

function printHelp() {
  console.log(`Usage: kronregistry get <namespace>/<name> [options]

Options:
  --view <view>   Progressive view: ${VALID_COMPONENT_VIEWS.join(' | ')} (default: full)
  --json          Machine-readable JSON output`);
}

export async function runGetCli(argv) {
  const { componentId, view, jsonMode, help } = parseArgs(argv);
  if (help) {
    printHelp();
    return;
  }
  if (!componentId) {
    throw new Error('Component ID is required (e.g., kronregistry get cl.blandskron/kroniam --view install --json)');
  }

  if (!componentId.includes('/')) {
    throw new Error(`Invalid component ID "${componentId}": expected "<namespace>/<name>"`);
  }

  const paths = createRegistryPaths(rootDir);
  const index = await readJson(paths.indexFile);
  const entry = (index.components ?? []).find((item) => item.id === componentId);
  if (!entry) {
    console.error(`Component "${componentId}" not found in KronRegistry.`);
    process.exitCode = 1;
    return;
  }

  const manifest = await readJson(path.join(rootDir, entry.manifestPath));
  const data = projectComponentView(manifest, view);

  if (jsonMode || view === 'full') {
    console.log(JSON.stringify(data, null, 2));
    return;
  }

  console.log(`${data.displayName ?? data.id} (${data.id}) [${data.lifecycle}, ${data.latest ?? 'unreleased'}]`);
  if (view === 'install' && data.primaryPackage) {
    console.log(`  Package: ${data.primaryPackage.registryType} ${data.primaryPackage.identifier}`);
    console.log(`  Install: ${data.primaryPackage.installCommand}`);
    console.log(`  Digest:  ${data.primaryPackage.digest ?? 'unknown'}`);
  } else if (view === 'compact') {
    console.log(`  ${data.summary}`);
    console.log(`  Capabilities: ${(data.capabilities ?? []).join(', ')}`);
  } else if (view === 'security') {
    console.log(`  License: ${data.license}`);
    console.log(`  External Audit: ${Boolean(data.security?.externalAudit)}`);
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  runGetCli(process.argv.slice(2)).catch((error) => {
    console.error(`Get component failed: ${error.message}`);
    process.exitCode = 1;
  });
}

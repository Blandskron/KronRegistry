#!/usr/bin/env node
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { searchRegistry } from '../src/application/query-engine.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

function parseArgs(argv) {
  const query = {
    category: [],
    capability: [],
    lifecycle: [],
    license: [],
    protocol: [],
    runtime: [],
    distribution: [],
    platform: [],
    validationStatus: [],
    tag: [],
    standard: [],
    componentType: [],
    namespace: [],
  };
  let jsonMode = false;
  let help = false;
  const positional = [];

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = () => {
      if (i + 1 >= argv.length) throw new Error(`Missing value for option ${arg}`);
      i += 1;
      return argv[i];
    };

    if (arg === '--help' || arg === '-h') help = true;
    else if (arg === '--json') jsonMode = true;
    else if (arg === '--q' || arg === '-q') query.q = next();
    else if (arg === '--category') query.category.push(next());
    else if (arg === '--capability') query.capability.push(next());
    else if (arg === '--lifecycle') query.lifecycle.push(next());
    else if (arg === '--license') query.license.push(next());
    else if (arg === '--protocol') query.protocol.push(next());
    else if (arg === '--runtime') query.runtime.push(next());
    else if (arg === '--distribution') query.distribution.push(next());
    else if (arg === '--platform') query.platform.push(next());
    else if (arg === '--validation') query.validationStatus.push(next());
    else if (arg === '--tag') query.tag.push(next());
    else if (arg === '--standard') query.standard.push(next());
    else if (arg === '--type' || arg === '--component-type') query.componentType.push(next());
    else if (arg === '--namespace') query.namespace.push(next());
    else if (arg === '--external-audit') query.externalAudit = true;
    else if (arg === '--has-digest') query.hasDigest = true;
    else if (arg === '--installable') query.installable = true;
    else if (arg === '--not-installable') query.installable = false;
    else if (arg === '--standalone') query.standalone = true;
    else if (arg === '--ecosystem-independent') query.ecosystemIndependent = true;
    else if (arg === '--limit') query.limit = Number.parseInt(next(), 10);
    else if (arg.startsWith('--')) throw new Error(`Unknown option: ${arg}`);
    else positional.push(arg);
  }

  if (!query.q && positional.length > 0) {
    query.q = positional.join(' ');
  }

  return { query, jsonMode, help };
}

function printHelp() {
  console.log(`Usage: npm run search -- [query text] [options]

Options:
  --q <text>                 Free-text search across IDs, summaries, capabilities, and tags
  --category <id>            Filter by category (repeatable or comma-separated)
  --capability <id>          Require capability ID (repeatable; AND semantics)
  --lifecycle <state>        Filter by lifecycle (stable, beta, alpha, in-development, ...)
  --license <spdx>           Filter by SPDX license (e.g., Apache-2.0, MIT)
  --protocol <name>          Filter by protocol (e.g., oidc, mcp, rest)
  --runtime <name>           Filter by runtime (e.g., docker, python, node, browser)
  --distribution <type>      Filter by distribution type (oci, pypi, npm, git-source, ...)
  --platform <name>          Filter by platform (e.g., linux/arm64)
  --installable              Only installable components
  --not-installable          Only non-installable components
  --standalone               Only standalone components
  --ecosystem-independent    Only ecosystem-independent components
  --limit <n>                Maximum number of results
  --json                     Machine-readable JSON output`);
}

export async function runSearchCli(argv) {
  const { query, jsonMode, help } = parseArgs(argv);
  if (help) {
    printHelp();
    return;
  }

  const result = await searchRegistry(rootDir, query);

  if (jsonMode) {
    console.log(JSON.stringify(result, null, 2));
    return;
  }

  console.log(`Found ${result.total} component(s) (showing ${result.returned}):`);
  for (const item of result.matches) {
    const version = item.latest ? `v${item.latest}` : 'unreleased';
    const status = item.installable ? 'installable' : 'not-installable';
    console.log(`  - ${item.displayName} (${item.id}) [${item.lifecycle}, ${version}, ${status}, ${item.license}]`);
    console.log(`    ${item.summary}`);
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  runSearchCli(process.argv.slice(2)).catch((error) => {
    console.error(`Search failed: ${error.message}`);
    process.exitCode = 1;
  });
}

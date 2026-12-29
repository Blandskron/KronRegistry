#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const IN_PROCESS_COMMANDS = Object.freeze({
  search: async (args) => (await import('./search.mjs')).runSearchCli(args),
  get: async (args) => (await import('./get.mjs')).runGetCli(args),
  resolve: async (args) => (await import('./resolve.mjs')).runResolveCli(args),
  blueprint: async (args) => (await import('./blueprint.mjs')).runBlueprintCli(args),
  compose: async (args) => (await import('./compose.mjs')).runComposeCli(args),
  mirror: async (args) => (await import('./mirror.mjs')).runMirrorCli(args),
  'osv-audit': async (args) => (await import('./osv-audit.mjs')).runOsvAuditCli(args),
  bench: async (args) => (await import('./bench.mjs')).runBenchCli(args),
  conformance: async (args) => (await import('./conformance.mjs')).runConformanceCli(args),
  scaffold: async (args) => (await import('./scaffold.mjs')).runScaffoldCli(args),
});

const SUBCOMMANDS = Object.freeze({
  mcp: 'mcp-server.mjs',
  api: 'api-server.mjs',
  federate: 'federate.mjs',
  validate: 'validate.mjs',
  freshness: 'freshness-report.mjs',
  upstream: 'check-upstream.mjs',
  verify: 'verify-submission.mjs',
});

function readPackageVersion() {
  const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
  return pkg.version;
}

function printHelp() {
  const version = readPackageVersion();
  console.log(`KronRegistry CLI v${version} — Open-source, provider-neutral infrastructure component registry

Usage:
  kronregistry <command> [options]

Commands:
  search      Query components with multi-facet filters (--capability, --installable, --json)
  get         Inspect a single component manifest (--view compact|install|security|full, --json)
  resolve     Resolve transitive dependencies, SemVer constraints, and platforms (--lock)
  blueprint   List or evaluate capability-slot blueprints (--list, --bind slot=id, --lock, --json)
  compose     Synthesize a provider-neutral stack & lockfile directly from capability needs
  mcp         Start the read-only Model Context Protocol (MCP) server over stdio
  api         Start the stateless read-only OpenAPI 3.1.0 HTTP API & Web Explorer
  federate    Load and verify a multi-registry federated catalog config
  mirror      Mirror a verified federated catalog into an air-gapped static directory
  osv-audit   Run read-only advisory OSV.dev vulnerability audit across catalog PURLs
  bench       Run reproducible live + synthetic scale performance benchmarks
  conformance Run Open Registry Specification v1.0 conformance suite (local or HTTPS)
  scaffold    Generate an honest provisional manifest draft from GitHub repository metadata
  validate    Validate schemas, manifests, blueprints, skills, and projection parity
  freshness   Audit verification freshness across components and blueprints
  upstream    Run advisory read-only upstream release drift check
  verify      Verify namespace ownership, OSI SPDX license, and digests for a manifest

Options:
  -h, --help      Show this help message
  -v, --version   Show installed version

Examples:
  npx -y @blandskron/kronregistry search --capability identity.oidc.provider --installable --json
  npx -y @blandskron/kronregistry get cl.blandskron/kroniam --view install --json
  npx -y @blandskron/kronregistry blueprint cl.blandskron/local-ai-rag-stack --json
  npx -y -p @blandskron/kronregistry kronregistry-mcp`);
}

async function main() {
  const [command, ...rest] = process.argv.slice(2);

  if (!command || command === '-h' || command === '--help') {
    printHelp();
    return;
  }

  if (command === '-v' || command === '--version') {
    console.log(readPackageVersion());
    return;
  }

  const inProcessRunner = IN_PROCESS_COMMANDS[command];
  if (inProcessRunner) {
    await inProcessRunner(rest);
    return;
  }

  const targetScript = SUBCOMMANDS[command];
  if (!targetScript) {
    console.error(`Unknown command "${command}". Run "kronregistry --help" to list available commands.`);
    process.exitCode = 1;
    return;
  }

  const result = spawnSync(process.execPath, [path.join(__dirname, targetScript), ...rest], {
    stdio: 'inherit',
  });

  if (result.error) {
    console.error(`Failed to execute "${command}": ${result.error.message}`);
    process.exitCode = 1;
    return;
  }

  process.exitCode = result.status ?? 0;
}

main().catch((error) => {
  console.error(`Command failed: ${error.message}`);
  process.exitCode = 1;
});

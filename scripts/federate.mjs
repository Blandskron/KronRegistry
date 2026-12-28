#!/usr/bin/env node
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadFederatedCatalog } from '../src/application/federation.mjs';
import { readJson } from '../src/io/json-store.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

async function main() {
  const args = process.argv.slice(2);
  const jsonMode = args.includes('--json');
  const configPath = args.find((arg) => !arg.startsWith('--'));

  if (!configPath || args.includes('--help') || args.includes('-h')) {
    console.log('Usage: npm run federate -- <federation-config.json> [--json]');
    return;
  }

  const resolvedConfigPath = path.resolve(process.cwd(), configPath);
  const config = await readJson(resolvedConfigPath);
  const result = await loadFederatedCatalog(rootDir, config, {
    baseDir: path.dirname(resolvedConfigPath),
  });

  if (jsonMode) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    console.log(
      `Federated catalog "${result.federationId}": ${result.ok ? 'OK' : 'FAILED'} (${result.componentCount} accepted, ${result.quarantined.length} quarantined)`,
    );
    for (const reg of result.registryReports) {
      console.log(
        `  - ${reg.id} [${reg.trustTier}, ${reg.status}]: ${reg.accepted} accepted, ${reg.rejected} rejected${reg.error ? ` (${reg.error})` : ''}`,
      );
    }
    if (result.diagnostics.length > 0) {
      console.log('Diagnostics:');
      for (const diag of result.diagnostics) {
        console.log(`  [${diag.code}] ${diag.message}`);
      }
    }
  }

  if (!result.ok) {
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(`Federation load failed: ${error.message}`);
  process.exitCode = 1;
});

#!/usr/bin/env node
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildRegistryProjections } from '../src/application/registry-builder.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

async function main() {
  const result = await buildRegistryProjections(rootDir, { write: true });
  const summary = {
    ok: true,
    components: result.index.componentCount,
    blueprints: result.blueprints.blueprintCount,
    activeCapabilities: result.capabilities.capabilityCount,
    categories: result.categories.categoryCount,
    graphNodes: result.graph.nodeCount,
    graphEdges: result.graph.edgeCount,
    outputs: [
      'registry/v1/index.json',
      'registry/v1/capabilities.json',
      'registry/v1/categories.json',
      'registry/v1/search-index.json',
      'registry/v1/compatibility.json',
      'registry/v1/blueprints.json',
      'registry/v1/graph.json',
      'registry/v1/snapshot.json',
      'registry/v1/revocations.json',
      '.well-known/kronregistry.json',
      'llms.txt',
    ],
  };

  if (process.argv.includes('--json')) {
    console.log(JSON.stringify(summary, null, 2));
  } else {
    console.log(
      `Built KronRegistry projections: ${summary.components} components, ${summary.blueprints} blueprints, ${summary.activeCapabilities} active capabilities, ${summary.categories} categories.`,
    );
    for (const file of summary.outputs) {
      console.log(`  - ${file}`);
    }
  }
}

main().catch((error) => {
  console.error(`Build failed: ${error.message}`);
  process.exitCode = 1;
});

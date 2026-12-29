#!/usr/bin/env node
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildRegistryProjections, loadCanonicalCatalog } from '../src/application/registry-builder.mjs';
import { buildStaticShards, SHARDING_AUTO_THRESHOLD } from '../src/application/shard-builder.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

async function main() {
  const result = await buildRegistryProjections(rootDir, { write: true });
  const forceShards = process.argv.includes('--shards');
  const skipShards = process.argv.includes('--no-shards');
  const shouldBuildShards =
    !skipShards && (forceShards || result.index.componentCount >= SHARDING_AUTO_THRESHOLD);

  const outputs = [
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
  ];

  let shardSummary = null;
  if (shouldBuildShards) {
    const { manifestRecords, taxonomy } = await loadCanonicalCatalog(rootDir);
    const shardsOut = path.join(rootDir, 'registry', 'v1', 'shards');
    const builtShards = await buildStaticShards(manifestRecords, taxonomy, {
      outDir: shardsOut,
      write: true,
    });
    shardSummary = {
      capabilityShards: builtShards.manifest.capabilityShardCount,
      categoryShards: builtShards.manifest.categoryShardCount,
      pages: builtShards.manifest.pageCount,
    };
    outputs.push('registry/v1/shards/manifest.json');
  }

  const summary = {
    ok: true,
    components: result.index.componentCount,
    blueprints: result.blueprints.blueprintCount,
    activeCapabilities: result.capabilities.capabilityCount,
    categories: result.categories.categoryCount,
    graphNodes: result.graph.nodeCount,
    graphEdges: result.graph.edgeCount,
    ...(shardSummary ? { shards: shardSummary } : {}),
    outputs,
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

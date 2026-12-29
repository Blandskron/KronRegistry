#!/usr/bin/env node
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { resolveRegistryBlueprint } from '../src/application/blueprint-resolver.mjs';
import { resolveRegistryCapabilities } from '../src/application/capability-solver.mjs';
import { projectComponentView } from '../src/application/component-view.mjs';
import { querySearchIndex, searchRegistry } from '../src/application/query-engine.mjs';
import {
  buildRegistryProjections,
  generateSearchIndexProjection,
  loadCanonicalCatalog,
} from '../src/application/registry-builder.mjs';
import { validateRegistry } from '../src/application/registry-validator.mjs';
import { resolveRegistryStack } from '../src/application/resolver.mjs';
import { buildStaticShards, queryStaticShards } from '../src/application/shard-builder.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return Number(sorted[idx].toFixed(4));
}

function makeSyntheticManifests(count, taxonomy) {
  const categories = taxonomy.categories.map((c) => c.id);
  const caps = taxonomy.capabilities.map((c) => c.id);
  const records = [];

  for (let i = 0; i < count; i += 1) {
    const ns = `org.synthetic-${i % 50}`;
    const name = `svc-${String(i).padStart(5, '0')}`;
    const cat = categories[i % categories.length];
    const cap1 = caps[i % caps.length];
    const cap2 = caps[(i * 7 + 3) % caps.length];
    const id = `${ns}/${name}`;

    records.push({
      relativePath: `catalog/v1/components/${ns}/${name}/manifest.json`,
      manifest: {
        id,
        namespace: ns,
        name,
        displayName: `Synthetic Service ${i}`,
        summary: `Synthetic architectural benchmark component for ${cap1}.`,
        description: `Synthetic stress-test entry #${i} used solely to evaluate static indexing scale.`,
        category: cat,
        tags: [cat, 'synthetic'],
        componentType: 'service',
        lifecycle: i % 5 === 0 ? 'beta' : 'stable',
        capabilities: [
          { id: cap1, summary: `Provides ${cap1}`, maturity: 'stable' },
          ...(cap2 !== cap1 ? [{ id: cap2, summary: `Provides ${cap2}`, maturity: 'beta' }] : []),
        ],
        versioning: { latest: '1.0.0', latestStable: '1.0.0', versions: [{ version: '1.0.0' }] },
        requirements: { runtimes: [{ name: 'docker', required: true }], platforms: ['linux/amd64', 'linux/arm64'] },
        dependencies: { required: [], optional: [], runtimeServices: [] },
        compatibility: {
          standalone: true,
          ecosystemIndependent: true,
          protocols: ['HTTP/2', 'OIDC'],
          standards: ['OCI Image'],
          integratesWith: [],
          incompatibleWith: [],
        },
        distribution: {
          primary: 'oci',
          installable: true,
          packages: [{ registryType: 'oci', identifier: `ghcr.io/${ns}/${name}`, version: '1.0.0', digest: 'sha256:' + 'a'.repeat(64) }],
          remotes: [],
        },
        interfaces: { documentation: { readme: `https://example.org/${name}` }, apiContracts: [], skills: [] },
        governance: {
          license: i % 2 === 0 ? 'Apache-2.0' : 'MIT',
          security: { externalAudit: i % 10 === 0, advisoriesUrl: `https://example.org/${name}/advisories` },
          validation: { status: 'verified', level: 'third-party', verifiedAt: '2026-12-28', evidence: [{ kind: 'repository' }] },
        },
      },
    });
  }
  return records;
}

function parseScales(argv) {
  const idx = argv.indexOf('--scales');
  if (idx !== -1 && argv[idx + 1]) {
    return argv[idx + 1]
      .split(',')
      .map((s) => Number.parseInt(s.trim(), 10))
      .filter((n) => Number.isFinite(n) && n > 0);
  }
  return [100, 1000];
}

export async function runBenchCli(argv = []) {
  if (argv.includes('--help') || argv.includes('-h')) {
    console.log('Usage: kronregistry bench [--scales 100,1000,10000] [--json]');
    return;
  }

  const jsonMode = argv.includes('--json');
  const scales = parseScales(argv);
  const { taxonomy, manifestRecords } = await loadCanonicalCatalog(rootDir);

  // Agentic UX token-reduction audit (progressive disclosure vs raw full payloads)
  const kroniamRecord = manifestRecords.find((r) => r.manifest.id === 'cl.blandskron/kroniam') ?? manifestRecords[0];
  const fullTokens = Math.ceil(JSON.stringify(kroniamRecord.manifest).length / 4);
  const installTokens = Math.ceil(
    JSON.stringify(projectComponentView(kroniamRecord.manifest, 'install')).length / 4,
  );
  const compactTokens = Math.ceil(
    JSON.stringify(projectComponentView(kroniamRecord.manifest, 'compact')).length / 4,
  );
  const agenticUx = {
    componentId: kroniamRecord.manifest.id,
    fullManifestTokens: fullTokens,
    compactViewTokens: compactTokens,
    installViewTokens: installTokens,
    installReductionPct: Number((((fullTokens - installTokens) / fullTokens) * 100).toFixed(1)),
    compactReductionPct: Number((((fullTokens - compactTokens) / fullTokens) * 100).toFixed(1)),
  };

  // 1. Live catalog measurements
  const tBuild0 = performance.now();
  const built = await buildRegistryProjections(rootDir, { write: false });
  const buildMs = Number((performance.now() - tBuild0).toFixed(2));

  const tVal0 = performance.now();
  const val = await validateRegistry(rootDir, { checkParity: true, referenceDate: new Date('2026-12-28T00:00:00Z') });
  const validateMs = Number((performance.now() - tVal0).toFixed(2));

  const searchSamples = [];
  for (let i = 0; i < 30; i += 1) {
    const t0 = performance.now();
    querySearchIndex(built.searchIndex, { q: 'local RAG system', installable: true });
    searchSamples.push(performance.now() - t0);
  }
  searchSamples.sort((a, b) => a - b);

  const tRes0 = performance.now();
  await resolveRegistryStack(rootDir, ['cl.blandskron/kronrag', 'org.keycloak/keycloak']);
  const resolveMs = Number((performance.now() - tRes0).toFixed(2));

  const tBp0 = performance.now();
  await resolveRegistryBlueprint(rootDir, 'cl.blandskron/authenticated-rag-service', {
    includeLockfile: true,
  });
  const blueprintMs = Number((performance.now() - tBp0).toFixed(2));

  const tComp0 = performance.now();
  await resolveRegistryCapabilities(rootDir, ['identity.oidc.provider', 'ai.rag.pipeline']);
  const composeMs = Number((performance.now() - tComp0).toFixed(2));

  await searchRegistry(rootDir, { capability: 'identity.oidc.provider' });

  // 2. Synthetic architectural stress test (explicitly labeled synthetic)
  const syntheticScales = [];
  for (const n of scales) {
    const records = makeSyntheticManifests(n, taxonomy);
    const tMono0 = performance.now();
    const monoIdx = generateSearchIndexProjection(records, taxonomy);
    const monoBuildMs = Number((performance.now() - tMono0).toFixed(2));
    const monoBytes = Buffer.byteLength(JSON.stringify(monoIdx), 'utf8');

    const monoLatencies = [];
    const targetCap = taxonomy.capabilities[0].id;
    for (let i = 0; i < 20; i += 1) {
      const t0 = performance.now();
      querySearchIndex(monoIdx, { capability: targetCap, installable: true });
      monoLatencies.push(performance.now() - t0);
    }
    monoLatencies.sort((a, b) => a - b);

    const tmpShardDir = await fs.mkdtemp(path.join(os.tmpdir(), `kronregistry-bench-${n}-`));
    try {
      const tShard0 = performance.now();
      await buildStaticShards(records, taxonomy, { outDir: tmpShardDir, write: true });
      const shardBuildMs = Number((performance.now() - tShard0).toFixed(2));

      const shardLatencies = [];
      for (let i = 0; i < 15; i += 1) {
        const t0 = performance.now();
        await queryStaticShards(tmpShardDir, { capability: targetCap, installable: true });
        shardLatencies.push(performance.now() - t0);
      }
      shardLatencies.sort((a, b) => a - b);

      syntheticScales.push({
        componentCount: n,
        monolithicIndexBytes: monoBytes,
        monolithicBuildMs: monoBuildMs,
        monolithicQueryP50Ms: percentile(monoLatencies, 50),
        monolithicQueryP95Ms: percentile(monoLatencies, 95),
        shardedBuildMs: shardBuildMs,
        shardedQueryP50Ms: percentile(shardLatencies, 50),
        shardedQueryP95Ms: percentile(shardLatencies, 95),
      });
    } finally {
      await fs.rm(tmpShardDir, { recursive: true, force: true });
    }
  }

  const report = {
    schemaVersion: '1.0.0',
    syntheticArchitecturalStressTest: true,
    disclaimer:
      'Synthetic scale results evaluate architectural scaling limits only and do not represent live adoption.',
    environment: {
      nodeVersion: process.version,
      platform: process.platform,
      arch: process.arch,
      rssMb: Number((process.memoryUsage().rss / (1024 * 1024)).toFixed(2)),
    },
    liveCatalog: {
      components: built.index.componentCount,
      blueprints: built.blueprints.blueprintCount,
      validationOk: val.ok,
      buildMs,
      validateMs,
      searchP50Ms: percentile(searchSamples, 50),
      searchP95Ms: percentile(searchSamples, 95),
      resolveMs,
      blueprintWithLockfileMs: blueprintMs,
      composeCapabilitiesMs: composeMs,
    },
    agenticUx,
    syntheticScales,
  };

  if (jsonMode) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(`KronRegistry Benchmark (${report.environment.nodeVersion}, ${report.environment.platform}/${report.environment.arch})`);
    console.log(
      `Live catalog (${report.liveCatalog.components} components, ${report.liveCatalog.blueprints} blueprints): build=${buildMs}ms, validate=${validateMs}ms, search p50=${report.liveCatalog.searchP50Ms}ms, resolve=${resolveMs}ms, blueprint+lock=${blueprintMs}ms`,
    );
    console.log('\nSynthetic Architectural Stress Test (NOT live adoption):');
    for (const s of syntheticScales) {
      console.log(
        `  N=${s.componentCount}: monolithic=${(s.monolithicIndexBytes / 1024).toFixed(1)}KB (query p50=${s.monolithicQueryP50Ms}ms) | sharded build=${s.shardedBuildMs}ms (disk shard query p50=${s.shardedQueryP50Ms}ms)`,
      );
    }
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  runBenchCli(process.argv.slice(2)).catch((error) => {
    console.error(`Benchmark failed: ${error.message}`);
    process.exitCode = 1;
  });
}

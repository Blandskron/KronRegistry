import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { loadCanonicalCatalog } from '../src/application/registry-builder.mjs';
import {
  SHARDING_AUTO_THRESHOLD,
  buildStaticShards,
  queryStaticShards,
} from '../src/application/shard-builder.mjs';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

test('Tier 1 static sharding compiles deterministic capability/category shards and answers selective O(1) queries', async () => {
  assert.equal(SHARDING_AUTO_THRESHOLD, 500);
  const { manifestRecords, taxonomy } = await loadCanonicalCatalog(repoRoot);
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'kronregistry-shards-'));

  try {
    const built1 = await buildStaticShards(manifestRecords, taxonomy, { outDir: tmpDir, write: true });
    const manifestRaw1 = await fs.readFile(path.join(tmpDir, 'manifest.json'), 'utf8');

    const built2 = await buildStaticShards(manifestRecords, taxonomy, { outDir: tmpDir, write: true });
    const manifestRaw2 = await fs.readFile(path.join(tmpDir, 'manifest.json'), 'utf8');

    assert.equal(manifestRaw1, manifestRaw2, 'Static shards must be byte-for-byte deterministic');
    assert.equal(built1.manifest.componentCount, manifestRecords.length);
    assert.equal(built2.manifest.spec, 'kronregistry-static-shards-v1');
    assert.ok(built1.manifest.capabilityShardCount >= 30);

    const oidcRes = await queryStaticShards(tmpDir, {
      capability: 'identity.oidc.provider',
      installable: true,
    });
    assert.equal(oidcRes.shardsRead, 1);
    assert.ok(oidcRes.total >= 2);
    assert.ok(oidcRes.results.some((r) => r.id === 'org.keycloak/keycloak'));
    assert.ok(oidcRes.results.some((r) => r.id === 'cl.blandskron/kroniam'));
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('reproducible benchmark CLI runs live catalog and clearly labeled synthetic stress test', async () => {
  const { stdout } = await execFileAsync(
    process.execPath,
    [path.join(repoRoot, 'scripts', 'bench.mjs'), '--scales', '50', '--json'],
    { cwd: repoRoot },
  );
  const report = JSON.parse(stdout);
  assert.equal(report.syntheticArchitecturalStressTest, true);
  assert.equal(report.liveCatalog.validationOk, true);
  assert.equal(report.liveCatalog.components, 22);
  assert.equal(report.syntheticScales.length, 1);
  assert.equal(report.syntheticScales[0].componentCount, 50);
  assert.ok(report.syntheticScales[0].monolithicIndexBytes > 0);
});

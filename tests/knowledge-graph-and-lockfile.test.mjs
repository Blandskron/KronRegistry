import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import {
  buildPackageUrl,
  generateLockfile,
  getKnowledgeGraph,
  resolveBlueprint,
  resolveCapabilities,
  resolveStack,
} from '../src/index.mjs';
import { loadCanonicalCatalog } from '../src/application/registry-builder.mjs';
import { readJson } from '../src/io/json-store.mjs';
import { validateJsonSchema } from '../src/schema/validator.mjs';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

test('buildPackageUrl emits valid ECMA-427 PURLs across OCI, PyPI, npm, GitHub, Cargo, and Maven', () => {
  assert.equal(
    buildPackageUrl({ registryType: 'oci', identifier: 'docker.io/blandskron/kroniam' }, '1.1.0'),
    'pkg:oci/kroniam@1.1.0?repository_url=docker.io%2Fblandskron',
  );
  assert.equal(
    buildPackageUrl({ registryType: 'pypi', identifier: 'agnara' }, '1.0.4'),
    'pkg:pypi/agnara@1.0.4',
  );
  assert.equal(
    buildPackageUrl({ registryType: 'npm', identifier: '@blandskron/design-system' }, '0.1.0-alpha.1'),
    'pkg:npm/%40blandskron/design-system@0.1.0-alpha.1',
  );
  assert.equal(
    buildPackageUrl({ registryType: 'github-release', identifier: 'sigstore/cosign' }, '3.1.7'),
    'pkg:github/sigstore/cosign@3.1.7',
  );
  assert.equal(
    buildPackageUrl({ registryType: 'cargo', identifier: 'serde' }, '1.0.0'),
    'pkg:cargo/serde@1.0.0',
  );
  assert.equal(
    buildPackageUrl({ registryType: 'maven', identifier: 'org.apache.kafka:kafka-clients' }, '4.0.0'),
    'pkg:maven/org.apache.kafka/kafka-clients@4.0.0',
  );
});

test('static typed Knowledge Graph conforms to graph.schema.json with epistemic provenance and inferred substitutes', async () => {
  const graphSchema = await readJson(path.join(repoRoot, 'schemas', 'v1', 'graph.schema.json'));
  const graph = await getKnowledgeGraph({ rootDir: repoRoot });

  assert.deepEqual(validateJsonSchema(graph, graphSchema), []);
  assert.ok(graph.nodeCount >= 100);
  assert.ok(graph.edgeCount >= 200);
  assert.ok(graph.relationCounts.PROVIDES_CAPABILITY >= 60);
  assert.ok(graph.relationCounts.REQUIRES_CAPABILITY >= 40);
  assert.ok(graph.relationCounts.DISTRIBUTES_ARTIFACT >= 20);
  assert.ok(graph.relationCounts.CAN_SUBSTITUTE >= 10);
  assert.ok(graph.relationCounts.BELONGS_TO_BLUEPRINT >= 20);

  // Inferred substitutes must be labeled provenance="inferred"
  const subEdges = graph.edges.filter((e) => e.type === 'CAN_SUBSTITUTE');
  assert.ok(subEdges.every((e) => e.provenance === 'inferred'));
  assert.ok(
    subEdges.some((e) => e.from === 'org.keycloak/keycloak' && e.to === 'cl.blandskron/kroniam'),
  );
});

test('generateLockfile emits deterministic SHA-256 lockfiles conforming to lockfile.schema.json with honest epistemic digestStatus', async () => {
  const lockfileSchema = await readJson(path.join(repoRoot, 'schemas', 'v1', 'lockfile.schema.json'));
  const { manifestRecords } = await loadCanonicalCatalog(repoRoot);

  // 1. Verified current release stack -> 100% verified digests
  const plan = await resolveStack(['cl.blandskron/kronrag'], {
    rootDir: repoRoot,
    includeOptional: true,
    strictInstallable: true,
  });
  const lock1 = generateLockfile(plan, manifestRecords, { kind: 'stack' });
  const lock2 = generateLockfile(plan, manifestRecords, { kind: 'stack' });
  assert.deepEqual(validateJsonSchema(lock1, lockfileSchema), []);
  assert.equal(lock1.integrity, lock2.integrity, 'Lockfile integrity hash must be deterministic');
  assert.ok(lock1.components.every((c) => c.digestStatus === 'verified' && c.purl?.startsWith('pkg:')));

  // 2. Historical version resolution -> honest "unverified-for-resolved-version"
  const histPlan = await resolveStack(['cl.blandskron/kroniam@<1.1.0'], { rootDir: repoRoot });
  const histLock = generateLockfile(histPlan, manifestRecords, { kind: 'stack' });
  assert.deepEqual(validateJsonSchema(histLock, lockfileSchema), []);
  assert.equal(histLock.components[0].version, '1.0.1');
  assert.equal(histLock.components[0].digest, null);
  assert.equal(histLock.components[0].digestStatus, 'unverified-for-resolved-version');
});

test('resolveCapabilities synthesizes provider-neutral multi-agent stacks and CLI compose outputs valid lockfile', async () => {
  const lockfileSchema = await readJson(path.join(repoRoot, 'schemas', 'v1', 'lockfile.schema.json'));

  const composed = await resolveCapabilities(
    [
      'mcp.gateway.proxy',
      'identity.oidc.provider',
      'security.policy.enforcement',
      'observability.metrics.monitoring',
    ],
    {
      rootDir: repoRoot,
      license: 'Apache-2.0',
      platform: 'linux/arm64',
      hasDigest: true,
    },
  );
  assert.equal(composed.ok, true, JSON.stringify(composed.conflicts));
  assert.equal(composed.slotPlan.length, 4);
  assert.ok(composed.slotPlan.every((s) => s.satisfied === true));
  assert.deepEqual(validateJsonSchema(composed.lockfile, lockfileSchema), []);
  assert.deepEqual(composed.lockfile.commonContainerPlatforms, ['linux/amd64', 'linux/arm64']);

  // Negative case: impossible constraint surfaces UNSATISFIED_CAPABILITY cleanly
  const impossible = await resolveCapabilities(['identity.oidc.provider'], {
    rootDir: repoRoot,
    license: 'MIT',
  });
  assert.equal(impossible.ok, false);
  assert.ok(impossible.conflicts.some((c) => c.code === 'UNSATISFIED_CAPABILITY'));

  // CLI compose subcommand via unified kronregistry CLI
  const { stdout } = await execFileAsync(
    process.execPath,
    [
      path.join(repoRoot, 'scripts', 'cli.mjs'),
      'compose',
      '--capability',
      'identity.oidc.provider',
      '--capability',
      'storage.vector.search',
      '--license',
      'Apache-2.0',
      '--json',
    ],
    { cwd: repoRoot },
  );
  const cliResult = JSON.parse(stdout);
  assert.equal(cliResult.ok, true);
  assert.deepEqual(validateJsonSchema(cliResult.lockfile, lockfileSchema), []);
});

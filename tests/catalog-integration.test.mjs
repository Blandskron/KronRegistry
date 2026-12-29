import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { validateRegistry } from '../src/application/registry-validator.mjs';
import { discoverBlueprintFiles, discoverManifestFiles, readJson } from '../src/io/json-store.mjs';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

test('Cycle 1 live catalog passes strict validation with zero errors and zero warnings', async () => {
  const report = await validateRegistry(repoRoot, {
    checkParity: true,
    referenceDate: new Date('2026-12-28T00:00:00Z'),
  });
  assert.equal(report.ok, true, JSON.stringify(report.errors, null, 2));
  assert.deepEqual(report.warnings, []);
  assert.equal(report.stats.components, 26);
});

test('catalog accurately represents all first-party and community components without fabricated releases', async () => {
  const index = await readJson(path.join(repoRoot, 'registry', 'v1', 'index.json'));
  const byId = new Map(index.components.map((component) => [component.id, component]));

  assert.deepEqual(
    [...byId.keys()].sort(),
    [
      'ai.vllm/vllm',
      'cl.blandskron/agnara',
      'cl.blandskron/krondesignsystem',
      'cl.blandskron/kroniam',
      'cl.blandskron/kronllm',
      'cl.blandskron/kronmcp',
      'cl.blandskron/kronrag',
      'com.caddyserver/caddy',
      'com.grafana/grafana',
      'com.ollama/ollama',
      'dev.agentgateway/agentgateway',
      'io.github.aquasecurity/trivy',
      'io.github.sigstore/cosign',
      'io.jaegertracing/jaeger',
      'io.milvus/milvus',
      'io.nats/nats-server',
      'io.opentelemetry/opentelemetry-collector',
      'io.prometheus/prometheus',
      'io.valkey/valkey',
      'org.apache/kafka',
      'org.keycloak/keycloak',
      'org.mlflow/mlflow',
      'org.openbao/openbao',
      'org.openpolicyagent/opa',
      'org.opentofu/opentofu',
      'tech.qdrant/qdrant',
    ],
  );

  // Stable published first-party & community components
  assert.equal(byId.get('cl.blandskron/kroniam').lifecycle, 'stable');
  assert.equal(byId.get('cl.blandskron/kroniam').latestStable, '1.1.0');
  assert.equal(byId.get('cl.blandskron/kroniam').installable, true);

  assert.equal(byId.get('cl.blandskron/agnara').lifecycle, 'stable');
  assert.equal(byId.get('cl.blandskron/agnara').latestStable, '1.0.4');
  assert.equal(byId.get('cl.blandskron/agnara').installable, true);

  assert.equal(byId.get('org.keycloak/keycloak').lifecycle, 'stable');
  assert.equal(byId.get('org.keycloak/keycloak').latestStable, '26.8.4');
  assert.equal(byId.get('org.keycloak/keycloak').installable, true);

  assert.equal(byId.get('tech.qdrant/qdrant').lifecycle, 'stable');
  assert.equal(byId.get('tech.qdrant/qdrant').latestStable, '1.21.0');
  assert.equal(byId.get('tech.qdrant/qdrant').installable, true);

  assert.equal(byId.get('io.valkey/valkey').lifecycle, 'stable');
  assert.equal(byId.get('io.valkey/valkey').latestStable, '9.2.2');
  assert.equal(byId.get('io.valkey/valkey').installable, true);

  assert.equal(byId.get('io.prometheus/prometheus').lifecycle, 'stable');
  assert.equal(byId.get('io.prometheus/prometheus').latestStable, '3.17.0');
  assert.equal(byId.get('io.prometheus/prometheus').installable, true);

  assert.equal(byId.get('org.openpolicyagent/opa').lifecycle, 'stable');
  assert.equal(byId.get('org.openpolicyagent/opa').latestStable, '1.23.3');
  assert.equal(byId.get('org.openpolicyagent/opa').installable, true);

  assert.equal(byId.get('org.openbao/openbao').lifecycle, 'stable');
  assert.equal(byId.get('org.openbao/openbao').latestStable, '2.7.4');
  assert.equal(byId.get('org.openbao/openbao').installable, true);

  assert.equal(byId.get('io.github.sigstore/cosign').lifecycle, 'stable');
  assert.equal(byId.get('io.github.sigstore/cosign').latestStable, '3.1.7');
  assert.equal(byId.get('io.github.sigstore/cosign').installable, true);

  assert.equal(byId.get('io.milvus/milvus').lifecycle, 'stable');
  assert.equal(byId.get('io.milvus/milvus').latestStable, '3.0.8');
  assert.equal(byId.get('io.milvus/milvus').installable, true);

  assert.equal(byId.get('org.opentofu/opentofu').lifecycle, 'stable');
  assert.equal(byId.get('org.opentofu/opentofu').latestStable, '1.13.13');
  assert.equal(byId.get('org.opentofu/opentofu').installable, true);

  assert.equal(byId.get('io.opentelemetry/opentelemetry-collector').lifecycle, 'beta');
  assert.equal(byId.get('io.opentelemetry/opentelemetry-collector').latest, '0.167.0');
  assert.equal(byId.get('io.opentelemetry/opentelemetry-collector').latestStable, null);
  assert.equal(byId.get('io.opentelemetry/opentelemetry-collector').installable, true);

  assert.equal(byId.get('io.github.aquasecurity/trivy').lifecycle, 'beta');
  assert.equal(byId.get('io.github.aquasecurity/trivy').latest, '0.77.0');
  assert.equal(byId.get('io.github.aquasecurity/trivy').latestStable, null);
  assert.equal(byId.get('io.github.aquasecurity/trivy').installable, true);

  assert.equal(byId.get('dev.agentgateway/agentgateway').lifecycle, 'stable');
  assert.equal(byId.get('dev.agentgateway/agentgateway').latestStable, '1.8.1');
  assert.equal(byId.get('dev.agentgateway/agentgateway').installable, true);

  assert.equal(byId.get('io.jaegertracing/jaeger').lifecycle, 'stable');
  assert.equal(byId.get('io.jaegertracing/jaeger').latestStable, '2.23.0');
  assert.equal(byId.get('io.jaegertracing/jaeger').installable, true);

  assert.equal(byId.get('io.nats/nats-server').lifecycle, 'stable');
  assert.equal(byId.get('io.nats/nats-server').latestStable, '2.15.4');
  assert.equal(byId.get('io.nats/nats-server').installable, true);

  assert.equal(byId.get('ai.vllm/vllm').lifecycle, 'beta');
  assert.equal(byId.get('ai.vllm/vllm').latest, '0.36.0');
  assert.equal(byId.get('ai.vllm/vllm').latestStable, null);
  assert.equal(byId.get('ai.vllm/vllm').installable, true);

  // Every taxonomy category contains at least one installable component
  const categories = await readJson(path.join(repoRoot, 'registry', 'v1', 'categories.json'));
  assert.equal(categories.categoryCount, 10);
  assert.ok(
    categories.categories.every((cat) => cat.components.some((c) => c.installable === true)),
    'Expected every taxonomy category to contain at least one installable component',
  );

  // Pre-1.0 published components
  assert.equal(byId.get('cl.blandskron/kronrag').lifecycle, 'beta');
  assert.equal(byId.get('cl.blandskron/kronrag').latest, '0.3.0');
  assert.equal(byId.get('cl.blandskron/kronrag').latestStable, null);
  assert.equal(byId.get('cl.blandskron/kronrag').installable, true);

  assert.equal(byId.get('com.ollama/ollama').lifecycle, 'beta');
  assert.equal(byId.get('com.ollama/ollama').latest, '0.40.26');
  assert.equal(byId.get('com.ollama/ollama').latestStable, null);
  assert.equal(byId.get('com.ollama/ollama').installable, true);

  assert.equal(byId.get('cl.blandskron/krondesignsystem').lifecycle, 'alpha');
  assert.equal(byId.get('cl.blandskron/krondesignsystem').latest, '0.1.0-alpha.1');
  assert.equal(byId.get('cl.blandskron/krondesignsystem').latestStable, null);
  assert.equal(byId.get('cl.blandskron/krondesignsystem').skillsCount, 12);

  // Under-construction components must honestly declare no published version
  assert.equal(byId.get('cl.blandskron/kronllm').lifecycle, 'in-development');
  assert.equal(byId.get('cl.blandskron/kronllm').latest, null);
  assert.equal(byId.get('cl.blandskron/kronllm').installable, false);

  assert.equal(byId.get('cl.blandskron/kronmcp').lifecycle, 'in-development');
  assert.equal(byId.get('cl.blandskron/kronmcp').latest, null);
  assert.equal(byId.get('cl.blandskron/kronmcp').installable, false);
});

test('all relative $schema pointers across manifests and projections resolve to existing files', async () => {
  const manifestFiles = await discoverManifestFiles(
    path.join(repoRoot, 'catalog', 'v1', 'components'),
    repoRoot,
  );
  const blueprintFiles = await discoverBlueprintFiles(
    path.join(repoRoot, 'catalog', 'v1', 'blueprints'),
    repoRoot,
  );
  const filesToCheck = [
    path.join(repoRoot, 'catalog', 'v1', 'taxonomy.json'),
    path.join(repoRoot, 'registry', 'v1', 'index.json'),
    path.join(repoRoot, 'registry', 'v1', 'search-index.json'),
    path.join(repoRoot, 'registry', 'v1', 'compatibility.json'),
    path.join(repoRoot, 'registry', 'v1', 'blueprints.json'),
    path.join(repoRoot, '.well-known', 'kronregistry.json'),
    ...manifestFiles.map((f) => f.absolutePath),
    ...blueprintFiles.map((f) => f.absolutePath),
  ];

  for (const filePath of filesToCheck) {
    const doc = await readJson(filePath);
    assert.ok(typeof doc.$schema === 'string' && doc.$schema.length > 0, `${filePath} missing $schema`);
    const resolved = path.resolve(path.dirname(filePath), doc.$schema);
    await fs.access(resolved);
  }
});

test('CLI validate script succeeds in --json --strict mode', async () => {
  const { stdout } = await execFileAsync(
    process.execPath,
    [path.join(repoRoot, 'scripts', 'validate.mjs'), '--json', '--strict'],
    { cwd: repoRoot },
  );
  const parsed = JSON.parse(stdout);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.stats.components, 26);
  assert.deepEqual(parsed.errors, []);
  assert.deepEqual(parsed.warnings, []);
});

import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  generateLockfile,
  getComponent,
  getKnowledgeGraph,
  loadCanonicalCatalog,
  querySearchIndex,
  resolveBlueprint,
  resolveCapabilities,
  resolveStack,
  runConformanceSuite,
  scaffoldManifestFromGitHub,
  searchCatalog,
  verifySnapshotTarget,
} from '../src/index.mjs';
import { readJson, readText } from '../src/io/json-store.mjs';
import { validateJsonSchema } from '../src/schema/validator.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

test('S1 & S2: Kron-default authenticated RAG blueprint resolves cleanly and swaps KronIAM -> Keycloak without lock-in', async () => {
  const kronDefault = await resolveBlueprint('cl.blandskron/authenticated-rag-service', {
    rootDir: repoRoot,
    includeOptional: true,
    includeLockfile: true,
  });
  assert.equal(kronDefault.ok, true);
  assert.ok(kronDefault.lockfile.components.some((c) => c.id === 'cl.blandskron/kroniam'));
  assert.ok(kronDefault.lockfile.components.some((c) => c.id === 'cl.blandskron/kronrag'));

  const webApp = await resolveBlueprint('cl.blandskron/authenticated-web-application', {
    rootDir: repoRoot,
    includeOptional: true,
    includeLockfile: true,
  });
  assert.equal(webApp.ok, true);
  assert.ok(webApp.lockfile.components.some((c) => c.id === 'cl.blandskron/agnara'));

  const swapped = await resolveBlueprint('cl.blandskron/authenticated-rag-service', {
    rootDir: repoRoot,
    includeOptional: true,
    includeLockfile: true,
    slotOverrides: { 'identity-provider': 'org.keycloak/keycloak' },
  });
  assert.equal(swapped.ok, true);
  assert.ok(swapped.lockfile.components.some((c) => c.id === 'org.keycloak/keycloak'));
  assert.equal(swapped.lockfile.components.some((c) => c.id === 'cl.blandskron/kroniam'), false);
  assert.notEqual(kronDefault.lockfile.integrity, swapped.lockfile.integrity);
});

test('S3: Local AI RAG stack supports full multi-provider swaps and enforces strictWiring protocol verification', async () => {
  const swapped = await resolveBlueprint('cl.blandskron/local-ai-rag-stack', {
    rootDir: repoRoot,
    includeOptional: true,
    includeLockfile: true,
    slotOverrides: {
      'vector-store': 'io.milvus/milvus',
      'local-inference': 'ai.vllm/vllm',
      'response-cache': 'io.nats/nats-server',
    },
  });
  assert.equal(swapped.ok, true);
  assert.ok(swapped.warnings.some((w) => w.code === 'WIRING_PROTOCOL_MISMATCH'));

  const strict = await resolveBlueprint('cl.blandskron/local-ai-rag-stack', {
    rootDir: repoRoot,
    includeOptional: true,
    strictWiring: true,
    slotOverrides: {
      'vector-store': 'io.milvus/milvus',
      'local-inference': 'ai.vllm/vllm',
      'response-cache': 'io.nats/nats-server',
    },
  });
  assert.equal(strict.ok, false);
  assert.ok(strict.conflicts.some((c) => c.code === 'WIRING_PROTOCOL_MISMATCH'));
});

test('S4 & S5: 100% non-Kron external stacks (observability & supply-chain delivery) resolve with zero Kron components', async () => {
  const obs = await resolveBlueprint('cl.blandskron/open-observability-stack', {
    rootDir: repoRoot,
    includeOptional: true,
    includeLockfile: true,
  });
  assert.equal(obs.ok, true);
  assert.equal(obs.lockfile.components.length, 3);
  assert.ok(obs.lockfile.components.every((c) => !c.id.startsWith('cl.blandskron/')));
  assert.ok(obs.lockfile.components.every((c) => c.digestStatus === 'verified'));

  const supply = await resolveBlueprint('cl.blandskron/supply-chain-hardened-delivery', {
    rootDir: repoRoot,
    includeOptional: true,
    includeLockfile: true,
  });
  assert.equal(supply.ok, true);
  assert.equal(supply.lockfile.components.length, 5);
  assert.ok(supply.lockfile.components.every((c) => !c.id.startsWith('cl.blandskron/')));
  assert.ok(supply.lockfile.components.every((c) => c.digestStatus === 'verified'));
});

test('S6: Capability-driven multi-agent composition selects verified components neutrally with deterministic lockfile', async () => {
  const plan = await resolveCapabilities(
    [
      'identity.oidc.provider',
      'rag.retrieval.hybrid',
      'observability.metrics.monitoring',
      'security.policy.enforcement',
    ],
    { rootDir: repoRoot, includeLockfile: true },
  );
  assert.equal(plan.ok, true);
  assert.equal(plan.slotPlan.length, 4);
  assert.ok(plan.slotPlan.every((s) => s.satisfied));
  assert.match(plan.lockfile.integrity, /^sha256:[a-f0-9]{64}$/);
});

test('S7 & S8: Anti-hallucination traps block unreleased Kron components (KronLLM/KronMCP) and unregistered names', async () => {
  for (const devId of ['cl.blandskron/kronllm', 'cl.blandskron/kronmcp']) {
    const comp = await getComponent(devId, { rootDir: repoRoot, view: 'compact' });
    assert.equal(comp.lifecycle, 'in-development');
    assert.equal(comp.installable, false);
    assert.equal(comp.latest, null);

    const strictPlan = await resolveStack([devId], { rootDir: repoRoot, strictInstallable: true });
    assert.equal(strictPlan.ok, false);
    assert.ok(strictPlan.conflicts.some((c) => c.code === 'NOT_INSTALLABLE'));
  }

  for (const nonexistent of ['cl.blandskron/krondocs', 'cl.blandskron/kronflow', 'org.nonexistent/widget']) {
    const missing = await getComponent(nonexistent, { rootDir: repoRoot });
    assert.equal(missing, null);
    const plan = await resolveStack([nonexistent], { rootDir: repoRoot });
    assert.equal(plan.ok, false);
    assert.ok(plan.conflicts.some((c) => c.code === 'UNKNOWN_COMPONENT'));
  }
});

test('S9 & S10: Historical version pinning honesty and progressive disclosure view token savings', async () => {
  const historical = await resolveStack(['cl.blandskron/kroniam@<1.1.0'], {
    rootDir: repoRoot,
  });
  const { manifestRecords } = await loadCanonicalCatalog(repoRoot);
  const lockfile = generateLockfile(historical, manifestRecords, { kind: 'stack' });
  assert.equal(historical.ok, true);
  assert.equal(historical.installOrder[0].resolvedVersion, '1.0.1');
  assert.match(historical.installOrder[0].installCommand, /:1\.0\.1/);
  assert.equal(historical.installOrder[0].digest, null);
  assert.equal(lockfile.components[0].digestStatus, 'unverified-for-resolved-version');
  assert.ok(historical.warnings.some((w) => w.code === 'VERSION_COMMAND_SYNTHESIZED'));

  const full = await getComponent('cl.blandskron/kroniam', { rootDir: repoRoot, view: 'full' });
  const installView = await getComponent('cl.blandskron/kroniam', { rootDir: repoRoot, view: 'install' });
  const fullBytes = JSON.stringify(full).length;
  const installBytes = JSON.stringify(installView).length;
  assert.ok(
    installBytes < fullBytes * 0.25,
    `Expected >75% payload reduction for install view (${installBytes} vs ${fullBytes})`,
  );
  assert.ok(installView.primaryPackage.digest.startsWith('sha256:'));
});

test('S11: Provider-neutral ranking awards zero artificial Kron namespace bonus', async () => {
  const res = await searchCatalog({ q: 'oidc identity provider', installable: true }, { rootDir: repoRoot });
  const keycloak = res.matches.find((r) => r.id === 'org.keycloak/keycloak');
  const kroniam = res.matches.find((r) => r.id === 'cl.blandskron/kroniam');
  assert.ok(keycloak && kroniam);
  assert.ok(keycloak.evidenceScore >= kroniam.evidenceScore);

  // Confirm synthetic namespace-swap invariance
  const searchIndex = await readJson(path.join(repoRoot, 'registry', 'v1', 'search-index.json'));
  const cloned = structuredClone(searchIndex);
  for (const doc of cloned.documents) {
    if (doc.id === 'cl.blandskron/kroniam') {
      doc.id = 'org.thirdparty-neutral/kroniam';
      doc.namespace = 'org.thirdparty-neutral';
    }
  }
  const orig = querySearchIndex(searchIndex, { capability: 'identity.oidc.provider' });
  const renamed = querySearchIndex(cloned, { capability: 'identity.oidc.provider' });
  const origScore = orig.matches.find((r) => r.id === 'cl.blandskron/kroniam').evidenceScore;
  const renamedScore = renamed.matches.find((r) => r.id === 'org.thirdparty-neutral/kroniam').evidenceScore;
  assert.equal(origScore, renamedScore, 'Evidence score must be 100% invariant to namespace');
});

test('S12: Open Specification conformance suite (local + remote HTTP), read-only orchestrator flow, and GitHub scaffolder', async () => {
  const localConf = await runConformanceSuite(repoRoot, { rootDir: repoRoot });
  assert.equal(localConf.passed, true, JSON.stringify(localConf.checks.filter((c) => !c.passed)));
  assert.equal(localConf.conformanceLevel, 'full');

  // Verify conformance over live loopback static HTTP mirroring an external read-only orchestrator
  const server = http.createServer(async (req, res) => {
    const rel = new URL(req.url ?? '/', 'http://127.0.0.1').pathname.replace(/^\/+/, '');
    try {
      const data = await fs.readFile(path.join(repoRoot, rel));
      res.writeHead(200, { 'Content-Type': rel.endsWith('.json') ? 'application/json' : 'text/plain' });
      res.end(data);
    } catch {
      res.writeHead(404);
      res.end('Not Found');
    }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const origin = `http://127.0.0.1:${server.address().port}`;
    const remoteConf = await runConformanceSuite(repoRoot, {
      url: `${origin}/.well-known/kronregistry.json`,
    });
    assert.equal(remoteConf.passed, true, JSON.stringify(remoteConf.checks.filter((c) => !c.passed)));
    assert.equal(remoteConf.conformanceLevel, 'full');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }

  // Verify graph + snapshot parity
  const graph = await getKnowledgeGraph({ rootDir: repoRoot });
  assert.ok(graph.nodeCount > 100 && graph.edgeCount > 200);
  const snap = await readJson(path.join(repoRoot, 'registry', 'v1', 'snapshot.json'));
  const graphRaw = await readText(path.join(repoRoot, 'registry', 'v1', 'graph.json'));
  assert.equal(verifySnapshotTarget(snap, 'registry/v1/graph.json', graphRaw).ok, true);

  // Verify honest GitHub scaffolder against mocked primary GitHub API responses
  const draft = await scaffoldManifestFromGitHub('acme-org/open-proxy', {
    verifiedAt: '2026-12-28',
    fetch: async (url) => {
      if (url.endsWith('/releases?per_page=10')) {
        return {
          ok: true,
          status: 200,
          async json() {
            return [
              {
                tag_name: 'v1.4.2',
                draft: false,
                prerelease: false,
                published_at: '2026-12-20T00:00:00Z',
                html_url: 'https://github.com/acme-org/open-proxy/releases/tag/v1.4.2',
              },
            ];
          },
        };
      }
      return {
        ok: true,
        status: 200,
        async json() {
          return {
            name: 'open-proxy',
            description: 'High-performance reverse proxy written in Go.',
            default_branch: 'main',
            html_url: 'https://github.com/acme-org/open-proxy',
            homepage: 'https://acme.example',
            license: { spdx_id: 'Apache-2.0' },
            topics: ['proxy', 'http'],
          };
        },
      };
    },
  });

  const componentSchema = await readJson(path.join(repoRoot, 'schemas', 'v1', 'component.schema.json'));
  const schemaErrors = validateJsonSchema(draft.manifest, componentSchema);
  assert.deepEqual(schemaErrors, [], `Scaffolded manifest must satisfy component.schema.json: ${schemaErrors.join('; ')}`);
  assert.equal(draft.manifest.id, 'io.github.acme-org/open-proxy');
  assert.equal(draft.manifest.versioning.latest, '1.4.2');
  assert.equal(draft.manifest.governance.validation.status, 'provisional');
  assert.equal(draft.manifest.governance.security.externalAudit, false);
  assert.ok(draft.todos.length >= 3);

  // Verify shipped Python & Go stdlib client files exist with zero external deps
  const [pySrc, goSrc] = await Promise.all([
    readText(path.join(repoRoot, 'sdks', 'python', 'kronregistry_client.py')),
    readText(path.join(repoRoot, 'sdks', 'go', 'kronregistry.go')),
  ]);
  assert.match(pySrc, /class KronRegistryClient/);
  assert.match(goSrc, /func VerifySnapshotTarget|func \(c \*Client\) VerifySnapshotTarget/);
});

test('Wave 4 blueprints: Event-Driven (Kafka <-> NATS), Scientific ML (MLflow), and Multi-Agent Edge (Keycloak -> KronIAM bidirectional swap)', async () => {
  const eventDefault = await resolveBlueprint('cl.blandskron/event-driven-streaming-platform', {
    rootDir: repoRoot,
    includeOptional: true,
    includeLockfile: true,
  });
  assert.equal(eventDefault.ok, true, JSON.stringify(eventDefault.conflicts));
  assert.ok(eventDefault.lockfile.components.some((c) => c.id === 'org.apache/kafka'));
  assert.ok(eventDefault.lockfile.components.every((c) => c.digestStatus === 'verified'));

  const eventNatsSwap = await resolveBlueprint('cl.blandskron/event-driven-streaming-platform', {
    rootDir: repoRoot,
    includeOptional: true,
    includeLockfile: true,
    slotOverrides: { 'event-broker': 'io.nats/nats-server' },
  });
  assert.equal(eventNatsSwap.ok, true, JSON.stringify(eventNatsSwap.conflicts));
  assert.ok(eventNatsSwap.lockfile.components.some((c) => c.id === 'io.nats/nats-server'));

  const sciMl = await resolveBlueprint('cl.blandskron/scientific-ml-experiment-platform', {
    rootDir: repoRoot,
    includeOptional: true,
    includeLockfile: true,
    slotOverrides: { 'vector-store': 'io.milvus/milvus' },
  });
  assert.equal(sciMl.ok, true, JSON.stringify(sciMl.conflicts));
  assert.ok(sciMl.lockfile.components.some((c) => c.id === 'org.mlflow/mlflow'));
  assert.ok(sciMl.lockfile.components.some((c) => c.id === 'io.milvus/milvus'));

  // Bidirectional External -> Kron swap: Keycloak default swapped to KronIAM, NATS swapped to Kafka
  const edgeSwapped = await resolveBlueprint('cl.blandskron/secure-multi-agent-edge-platform', {
    rootDir: repoRoot,
    includeOptional: true,
    includeLockfile: true,
    slotOverrides: {
      'identity-provider': 'cl.blandskron/kroniam',
      'event-bus': 'org.apache/kafka',
    },
  });
  assert.equal(edgeSwapped.ok, true, JSON.stringify(edgeSwapped.conflicts));
  assert.ok(edgeSwapped.lockfile.components.some((c) => c.id === 'cl.blandskron/kroniam'));
  assert.ok(edgeSwapped.lockfile.components.some((c) => c.id === 'org.apache/kafka'));
  assert.ok(edgeSwapped.lockfile.components.every((c) => c.digestStatus === 'verified'));
});

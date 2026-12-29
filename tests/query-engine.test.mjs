import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { querySearchIndex, searchRegistry, tokenizeText } from '../src/application/query-engine.mjs';
import { readJson } from '../src/io/json-store.mjs';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

test('tokenizeText normalizes dotted, hyphenated, and mixed-case identifiers', () => {
  const tokens = tokenizeText('KronIAM identity.oidc.provider Apache-2.0');
  assert.ok(tokens.includes('kroniam'));
  assert.ok(tokens.includes('identity.oidc.provider'));
  assert.ok(tokens.includes('oidc'));
  assert.ok(tokens.includes('apache'));
});

test('querySearchIndex filters by multiple facets with deterministic ranking', async () => {
  const searchIndex = await readJson(path.join(repoRoot, 'registry', 'v1', 'search-index.json'));

  const oidc = querySearchIndex(searchIndex, {
    capability: 'identity.oidc.provider',
    installable: true,
    license: 'apache-2.0',
  });
  assert.equal(oidc.total, 2);
  assert.deepEqual(
    oidc.matches.map((m) => m.id).sort(),
    ['cl.blandskron/kroniam', 'org.keycloak/keycloak'],
  );

  // AND semantics for multiple capabilities
  const dualSurface = querySearchIndex(searchIndex, {
    capability: ['runtime.adapter.http', 'runtime.adapter.mcp'],
    installable: true,
  });
  assert.equal(dualSurface.total, 1);
  assert.equal(dualSurface.matches[0].id, 'cl.blandskron/agnara');

  // Non-installable components filter cleanly
  const unreleased = querySearchIndex(searchIndex, { installable: false });
  assert.deepEqual(
    unreleased.matches.map((m) => m.id).sort(),
    ['cl.blandskron/kronllm', 'cl.blandskron/kronmcp'],
  );

  // Protocol + distribution + limit
  const ociInstallable = querySearchIndex(searchIndex, {
    distribution: 'oci',
    installable: true,
  });
  assert.deepEqual(
    ociInstallable.matches.map((m) => m.id).sort(),
    [
      'ai.vllm/vllm',
      'cl.blandskron/kroniam',
      'cl.blandskron/kronrag',
      'com.caddyserver/caddy',
      'com.grafana/grafana',
      'com.ollama/ollama',
      'io.github.aquasecurity/trivy',
      'io.jaegertracing/jaeger',
      'io.milvus/milvus',
      'io.nats/nats-server',
      'io.opentelemetry/opentelemetry-collector',
      'io.prometheus/prometheus',
      'io.valkey/valkey',
      'org.apache/kafka',
      'org.keycloak/keycloak',
      'org.openbao/openbao',
      'org.openpolicyagent/opa',
      'tech.qdrant/qdrant',
    ],
  );

  const ghReleases = querySearchIndex(searchIndex, {
    category: 'developer-tools',
    distribution: 'github-release',
    installable: true,
  });
  assert.deepEqual(
    ghReleases.matches.map((m) => m.id).sort(),
    ['io.github.sigstore/cosign', 'org.opentofu/opentofu'],
  );

  // Free-text relevance puts exact component name first
  const textSearch = querySearchIndex(searchIndex, { q: 'agnara' });
  assert.ok(textSearch.total >= 2);
  assert.equal(textSearch.matches[0].id, 'cl.blandskron/agnara');

  // Negative query returns empty set
  const none = querySearchIndex(searchIndex, {
    capability: 'identity.oidc.provider',
    license: 'MIT',
  });
  assert.equal(none.total, 0);
  assert.deepEqual(none.matches, []);

  // Natural-language queries work via BM25 + taxonomy synonyms + light stemming
  const localRag = querySearchIndex(searchIndex, { q: 'local RAG system', installable: true });
  assert.ok(localRag.total >= 3, `Expected >= 3 hits for "local RAG system", got ${localRag.total}`);
  assert.ok(
    localRag.matches.slice(0, 3).some((m) => m.id === 'cl.blandskron/kronrag'),
    'KronRAG should rank in top 3 for "local RAG system"',
  );
  assert.ok(Array.isArray(localRag.matches[0].matchReasons) && localRag.matches[0].matchReasons.length > 0);
  assert.equal(typeof localRag.matches[0].evidenceScore, 'number');

  const secretsMgr = querySearchIndex(searchIndex, { q: 'secrets manager', installable: true });
  assert.ok(secretsMgr.total >= 1);
  assert.equal(secretsMgr.matches[0].id, 'org.openbao/openbao');

  const multiAgent = querySearchIndex(searchIndex, {
    q: 'multi-agent authentication observability',
    installable: true,
  });
  assert.ok(multiAgent.total >= 2);
  assert.equal(multiAgent.matches[0].id, 'dev.agentgateway/agentgateway');

  // Exact-boundary matching prevents substring false positives ("rag" must NOT match "storage" -> nats-server)
  const ragExact = querySearchIndex(searchIndex, { q: 'rag', installable: true });
  assert.equal(
    ragExact.matches.some((m) => m.id === 'io.nats/nats-server'),
    false,
    '"rag" must not match "storage" substring on io.nats/nats-server',
  );

  // Provider-neutral ranking invariance: permuting component namespaces must NOT change ranking order
  const syntheticDocs = [
    { ...searchIndex.documents.find((d) => d.id === 'cl.blandskron/kroniam') },
    { ...searchIndex.documents.find((d) => d.id === 'org.keycloak/keycloak') },
  ];
  const baseOrder = querySearchIndex(
    { ...searchIndex, documents: syntheticDocs },
    { capability: 'identity.oidc.provider', installable: true },
  ).matches.map((m) => m.name);

  const renamedDocs = syntheticDocs.map((doc) => ({
    ...doc,
    namespace: doc.namespace === 'cl.blandskron' ? 'zz.renamed' : 'aa.renamed',
    id: `${doc.namespace === 'cl.blandskron' ? 'zz.renamed' : 'aa.renamed'}/${doc.name}`,
  }));
  const permutedOrder = querySearchIndex(
    { ...searchIndex, documents: renamedDocs },
    { capability: 'identity.oidc.provider', installable: true },
  ).matches.map((m) => m.name);

  assert.deepEqual(
    permutedOrder,
    baseOrder,
    'Ranking order must be strictly invariant to vendor/namespace alphabetical renaming',
  );

  // New M2.1 facet filters: tag, componentType, hasDigest
  const gatewayFilter = querySearchIndex(searchIndex, { componentType: 'gateway', hasDigest: true });
  assert.deepEqual(gatewayFilter.matches.map((m) => m.id), ['dev.agentgateway/agentgateway']);
});

test('search CLI supports multi-facet JSON queries', async () => {
  const direct = await searchRegistry(repoRoot, { runtime: 'browser', license: 'MIT' });
  assert.equal(direct.total, 1);
  assert.equal(direct.matches[0].id, 'cl.blandskron/krondesignsystem');

  const { stdout } = await execFileAsync(
    process.execPath,
    [
      path.join(repoRoot, 'scripts', 'search.mjs'),
      '--capability',
      'rag.retrieval.hybrid',
      '--installable',
      '--json',
    ],
    { cwd: repoRoot },
  );
  const parsed = JSON.parse(stdout);
  assert.equal(parsed.total, 3);
  assert.deepEqual(
    parsed.matches.map((m) => m.id).sort(),
    ['cl.blandskron/kronrag', 'io.milvus/milvus', 'tech.qdrant/qdrant'],
  );
});

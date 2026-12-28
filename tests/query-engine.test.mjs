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
    unreleased.matches.map((m) => m.id),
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
      'com.ollama/ollama',
      'io.github.aquasecurity/trivy',
      'io.jaegertracing/jaeger',
      'io.milvus/milvus',
      'io.nats/nats-server',
      'io.opentelemetry/opentelemetry-collector',
      'io.prometheus/prometheus',
      'io.valkey/valkey',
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

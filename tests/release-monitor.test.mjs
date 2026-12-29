import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { checkUpstreamReleases } from '../src/application/release-monitor.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

function jsonResponse(payload, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async json() {
      return payload;
    },
  };
}

test('checkUpstreamReleases detects updates, up-to-date entries, first releases, and isolated errors without auto-merging', async () => {
  const mockFetch = async (url) => {
    if (url.includes('hub.docker.com/v2/repositories/blandskron/kroniam')) {
      return jsonResponse({ results: [{ name: 'latest' }, { name: '1.2.0' }, { name: '1.1.0' }] });
    }
    if (url.includes('hub.docker.com/v2/repositories/blandskron/kronrag')) {
      return jsonResponse({ results: [{ name: 'latest' }, { name: '0.3.0' }] });
    }
    if (url.includes('pypi.org/pypi/agnara/json')) {
      return jsonResponse({ info: { version: '1.0.4' } });
    }
    if (url.includes('registry.npmjs.org/@blandskron/design-system')) {
      return jsonResponse({ 'dist-tags': { latest: '0.1.0-alpha.2' } });
    }
    if (url.includes('api.github.com/repos/Blandskron/KronLLM/releases')) {
      return jsonResponse([]);
    }
    if (url.includes('api.github.com/repos/Blandskron/KronMCP/releases')) {
      return jsonResponse({ message: 'rate limit' }, 403);
    }
    if (url.includes('api.github.com/repos/keycloak/keycloak/releases')) {
      return jsonResponse([{ tag_name: '26.8.4', draft: false }]);
    }
    if (url.includes('hub.docker.com/v2/repositories/qdrant/qdrant')) {
      return jsonResponse({ results: [{ name: 'latest' }, { name: 'v1.21.0' }] });
    }
    if (url.includes('hub.docker.com/v2/repositories/valkey/valkey')) {
      return jsonResponse({ results: [{ name: 'latest' }, { name: '9.2.2-alpine3.25' }] });
    }
    if (url.includes('api.github.com/repos/valkey-io/valkey/releases')) {
      return jsonResponse([{ tag_name: '9.2.2', draft: false }]);
    }
    if (url.includes('hub.docker.com/v2/repositories/ollama/ollama')) {
      return jsonResponse({ results: [{ name: 'latest' }, { name: '0.40.26' }] });
    }
    if (url.includes('hub.docker.com/v2/repositories/prom/prometheus')) {
      return jsonResponse({ results: [{ name: 'latest' }, { name: 'v3.17.0' }] });
    }
    if (url.includes('hub.docker.com/v2/repositories/openpolicyagent/opa')) {
      return jsonResponse({ results: [{ name: 'latest' }, { name: '1.23.3' }] });
    }
    if (url.includes('hub.docker.com/v2/repositories/openbao/openbao')) {
      return jsonResponse({ results: [{ name: 'latest' }, { name: '2.7.4' }] });
    }
    if (url.includes('api.github.com/repos/sigstore/cosign/releases')) {
      return jsonResponse([{ tag_name: 'v3.1.7', draft: false }]);
    }
    if (url.includes('hub.docker.com/v2/repositories/milvusdb/milvus')) {
      return jsonResponse({ results: [{ name: 'latest' }, { name: 'v3.0.8-gpu' }] });
    }
    if (url.includes('api.github.com/repos/milvus-io/milvus/releases')) {
      return jsonResponse([{ tag_name: 'v3.0.8', draft: false }]);
    }
    if (url.includes('hub.docker.com/v2/repositories/otel/opentelemetry-collector-contrib')) {
      return jsonResponse({ results: [{ name: 'latest' }, { name: '0.167.0' }] });
    }
    if (url.includes('hub.docker.com/v2/repositories/aquasec/trivy')) {
      return jsonResponse({ results: [{ name: 'latest' }, { name: '0.77.0' }] });
    }
    if (url.includes('api.github.com/repos/opentofu/opentofu/releases')) {
      return jsonResponse([{ tag_name: 'v1.13.13', draft: false }]);
    }
    if (url.includes('api.github.com/repos/agentgateway/agentgateway/releases')) {
      return jsonResponse([{ tag_name: 'v1.8.1', draft: false }]);
    }
    if (url.includes('hub.docker.com/v2/repositories/vllm/vllm-openai')) {
      return jsonResponse({ results: [{ name: 'latest' }, { name: 'v0.36.0' }] });
    }
    if (url.includes('hub.docker.com/v2/repositories/jaegertracing/jaeger')) {
      return jsonResponse({ results: [{ name: 'latest' }, { name: '2.23.0' }] });
    }
    if (url.includes('hub.docker.com/v2/repositories/library/nats')) {
      return jsonResponse({ results: [{ name: 'latest' }, { name: '2.15.4' }] });
    }
    if (url.includes('hub.docker.com/v2/repositories/apache/kafka')) {
      return jsonResponse({ results: [{ name: 'latest' }, { name: '4.4.0' }] });
    }
    if (url.includes('pypi.org/pypi/mlflow/json')) {
      return jsonResponse({ info: { version: '3.19.0' } });
    }
    if (url.includes('hub.docker.com/v2/repositories/library/caddy')) {
      return jsonResponse({ results: [{ name: 'latest' }, { name: '2.11.9' }] });
    }
    if (url.includes('hub.docker.com/v2/repositories/grafana/grafana')) {
      return jsonResponse({ results: [{ name: 'latest' }, { name: '13.4.1' }] });
    }
    return jsonResponse({}, 404);
  };

  const report = await checkUpstreamReleases(repoRoot, { fetch: mockFetch });
  assert.equal(report.autoMergeAllowed, false);
  assert.equal(report.summary.total, 26);
  assert.equal(report.summary.updatesAvailable, 2); // KronIAM 1.2.0 + KronDesignSystem 0.1.0-alpha.2
  assert.equal(report.summary.upToDate, 22);
  assert.equal(report.summary.unreleased, 1); // KronLLM []
  assert.equal(report.summary.failed, 1); // KronMCP 403 isolated cleanly

  const byId = new Map(report.items.map((i) => [i.id, i]));
  assert.equal(byId.get('cl.blandskron/kroniam').status, 'update-available');
  assert.equal(byId.get('cl.blandskron/kroniam').upstreamLatest, '1.2.0');
  assert.equal(byId.get('cl.blandskron/krondesignsystem').status, 'update-available');
  assert.equal(byId.get('cl.blandskron/agnara').status, 'up-to-date');
  assert.equal(byId.get('cl.blandskron/kronrag').status, 'up-to-date');
  assert.equal(byId.get('org.keycloak/keycloak').status, 'up-to-date');
  assert.equal(byId.get('tech.qdrant/qdrant').status, 'up-to-date');
  assert.equal(byId.get('io.valkey/valkey').status, 'up-to-date');
  assert.equal(byId.get('com.ollama/ollama').status, 'up-to-date');
  assert.equal(byId.get('io.prometheus/prometheus').status, 'up-to-date');
  assert.equal(byId.get('org.openpolicyagent/opa').status, 'up-to-date');
  assert.equal(byId.get('org.openbao/openbao').status, 'up-to-date');
  assert.equal(byId.get('io.github.sigstore/cosign').status, 'up-to-date');
  assert.equal(byId.get('io.milvus/milvus').status, 'up-to-date');
  assert.equal(byId.get('io.opentelemetry/opentelemetry-collector').status, 'up-to-date');
  assert.equal(byId.get('io.github.aquasecurity/trivy').status, 'up-to-date');
  assert.equal(byId.get('org.opentofu/opentofu').status, 'up-to-date');
  assert.equal(byId.get('dev.agentgateway/agentgateway').status, 'up-to-date');
  assert.equal(byId.get('ai.vllm/vllm').status, 'up-to-date');
  assert.equal(byId.get('io.jaegertracing/jaeger').status, 'up-to-date');
  assert.equal(byId.get('io.nats/nats-server').status, 'up-to-date');
  assert.equal(byId.get('cl.blandskron/kronllm').status, 'unreleased');
  assert.equal(byId.get('cl.blandskron/kronmcp').status, 'check-failed');
});

test('checkUpstreamReleases scopes optional GITHUB_TOKEN strictly to api.github.com and ignores prereleases when stable exists', async () => {
  const seenAuth = [];
  const mockFetch = async (url, init = {}) => {
    seenAuth.push({ url, auth: init.headers?.Authorization ?? null });
    if (url.includes('hub.docker.com/v2/repositories/blandskron/kroniam')) {
      return jsonResponse({ results: [{ name: '1.1.0' }] });
    }
    if (url.includes('hub.docker.com/v2/repositories/blandskron/kronrag')) {
      return jsonResponse({ results: [{ name: '0.3.0' }] });
    }
    if (url.includes('pypi.org/pypi/agnara/json')) {
      return jsonResponse({ info: { version: '1.0.4' } });
    }
    if (url.includes('registry.npmjs.org/@blandskron/design-system')) {
      return jsonResponse({ 'dist-tags': { latest: '0.1.0-alpha.1' } });
    }
    if (url.includes('api.github.com/repos/Blandskron/KronLLM/releases')) {
      return jsonResponse([]);
    }
    if (url.includes('api.github.com/repos/Blandskron/KronMCP/releases')) {
      return jsonResponse([]);
    }
    if (url.includes('api.github.com/repos/keycloak/keycloak/releases')) {
      return jsonResponse([
        { tag_name: '26.9.0-rc.1', draft: false, prerelease: true },
        { tag_name: '26.8.4', draft: false, prerelease: false },
      ]);
    }
    if (url.includes('hub.docker.com/v2/repositories/qdrant/qdrant')) {
      return jsonResponse({ results: [{ name: 'v1.21.0' }] });
    }
    if (url.includes('hub.docker.com/v2/repositories/valkey/valkey')) {
      return jsonResponse({ results: [{ name: '9.2.2' }] });
    }
    if (url.includes('hub.docker.com/v2/repositories/ollama/ollama')) {
      return jsonResponse({ results: [{ name: '0.40.26' }] });
    }
    if (url.includes('hub.docker.com/v2/repositories/prom/prometheus')) {
      return jsonResponse({ results: [{ name: 'v3.17.0' }] });
    }
    if (url.includes('hub.docker.com/v2/repositories/openpolicyagent/opa')) {
      return jsonResponse({ results: [{ name: '1.23.3' }] });
    }
    if (url.includes('hub.docker.com/v2/repositories/openbao/openbao')) {
      return jsonResponse({ results: [{ name: '2.7.4' }] });
    }
    if (url.includes('api.github.com/repos/sigstore/cosign/releases')) {
      return jsonResponse([
        { tag_name: 'v3.2.0-rc.0', draft: false, prerelease: true },
        { tag_name: 'v3.1.7', draft: false, prerelease: false },
      ]);
    }
    if (url.includes('hub.docker.com/v2/repositories/milvusdb/milvus')) {
      return jsonResponse({ results: [{ name: 'latest' }, { name: 'v3.0.8-gpu' }] });
    }
    if (url.includes('api.github.com/repos/milvus-io/milvus/releases')) {
      return jsonResponse([
        { tag_name: 'v3.1.0-rc.1', draft: false, prerelease: true },
        { tag_name: 'v3.0.8', draft: false, prerelease: false },
      ]);
    }
    if (url.includes('hub.docker.com/v2/repositories/otel/opentelemetry-collector-contrib')) {
      return jsonResponse({ results: [{ name: '0.167.0' }] });
    }
    if (url.includes('hub.docker.com/v2/repositories/aquasec/trivy')) {
      return jsonResponse({ results: [{ name: '0.77.0' }] });
    }
    if (url.includes('api.github.com/repos/opentofu/opentofu/releases')) {
      return jsonResponse([
        { tag_name: 'v1.14.0-rc1', draft: false, prerelease: true },
        { tag_name: 'v1.13.13', draft: false, prerelease: false },
      ]);
    }
    if (url.includes('api.github.com/repos/agentgateway/agentgateway/releases')) {
      return jsonResponse([{ tag_name: 'v1.8.1', draft: false, prerelease: false }]);
    }
    if (url.includes('hub.docker.com/v2/repositories/vllm/vllm-openai')) {
      return jsonResponse({ results: [{ name: 'v0.36.0' }] });
    }
    if (url.includes('hub.docker.com/v2/repositories/jaegertracing/jaeger')) {
      return jsonResponse({ results: [{ name: '2.23.0' }] });
    }
    if (url.includes('hub.docker.com/v2/repositories/library/nats')) {
      return jsonResponse({ results: [{ name: '2.15.4' }] });
    }
    if (url.includes('hub.docker.com/v2/repositories/apache/kafka')) {
      return jsonResponse({ results: [{ name: '4.4.0' }] });
    }
    if (url.includes('pypi.org/pypi/mlflow/json')) {
      return jsonResponse({ info: { version: '3.19.0' } });
    }
    if (url.includes('hub.docker.com/v2/repositories/library/caddy')) {
      return jsonResponse({ results: [{ name: '2.11.9' }] });
    }
    if (url.includes('hub.docker.com/v2/repositories/grafana/grafana')) {
      return jsonResponse({ results: [{ name: '13.4.1' }] });
    }
    return jsonResponse({}, 404);
  };

  const report = await checkUpstreamReleases(repoRoot, {
    fetch: mockFetch,
    githubToken: 'ghp_test_scoped_token',
  });

  assert.equal(report.summary.failed, 0);
  assert.equal(report.summary.updatesAvailable, 0);
  const byId = new Map(report.items.map((i) => [i.id, i]));
  assert.equal(byId.get('org.keycloak/keycloak').upstreamLatest, '26.8.4');
  assert.equal(byId.get('io.github.sigstore/cosign').upstreamLatest, '3.1.7');

  const ghCalls = seenAuth.filter((entry) => entry.url.startsWith('https://api.github.com/'));
  const nonGhCalls = seenAuth.filter((entry) => !entry.url.startsWith('https://api.github.com/'));
  assert.ok(ghCalls.length >= 4);
  assert.ok(nonGhCalls.length >= 8);
  assert.ok(
    ghCalls.every((entry) => entry.auth === 'Bearer ghp_test_scoped_token'),
    'Expected GITHUB_TOKEN to be attached to all api.github.com calls',
  );
  assert.ok(
    nonGhCalls.every((entry) => entry.auth === null),
    'GITHUB_TOKEN must never leak to Docker Hub, PyPI, or npm requests',
  );
});

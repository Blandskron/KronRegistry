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
    return jsonResponse({}, 404);
  };

  const report = await checkUpstreamReleases(repoRoot, { fetch: mockFetch });
  assert.equal(report.autoMergeAllowed, false);
  assert.equal(report.summary.total, 14);
  assert.equal(report.summary.updatesAvailable, 2); // KronIAM 1.2.0 + KronDesignSystem 0.1.0-alpha.2
  assert.equal(report.summary.upToDate, 10); // Agnara, KronRAG, Keycloak, Qdrant, Valkey, Ollama, Prometheus, OPA, OpenBao, Cosign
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
  assert.equal(byId.get('cl.blandskron/kronllm').status, 'unreleased');
  assert.equal(byId.get('cl.blandskron/kronmcp').status, 'check-failed');
});

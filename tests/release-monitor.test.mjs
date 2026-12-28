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
      return jsonResponse({ results: [{ name: 'latest' }, { name: '0.2.0' }] });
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
    return jsonResponse({}, 404);
  };

  const report = await checkUpstreamReleases(repoRoot, { fetch: mockFetch });
  assert.equal(report.autoMergeAllowed, false);
  assert.equal(report.summary.total, 6);
  assert.equal(report.summary.updatesAvailable, 2); // KronIAM 1.2.0 + KronDesignSystem 0.1.0-alpha.2
  assert.equal(report.summary.upToDate, 2); // Agnara 1.0.4 + KronRAG 0.2.0
  assert.equal(report.summary.unreleased, 1); // KronLLM []
  assert.equal(report.summary.failed, 1); // KronMCP 403 isolated cleanly

  const byId = new Map(report.items.map((i) => [i.id, i]));
  assert.equal(byId.get('cl.blandskron/kroniam').status, 'update-available');
  assert.equal(byId.get('cl.blandskron/kroniam').upstreamLatest, '1.2.0');
  assert.equal(byId.get('cl.blandskron/krondesignsystem').status, 'update-available');
  assert.equal(byId.get('cl.blandskron/agnara').status, 'up-to-date');
  assert.equal(byId.get('cl.blandskron/kronrag').status, 'up-to-date');
  assert.equal(byId.get('cl.blandskron/kronllm').status, 'unreleased');
  assert.equal(byId.get('cl.blandskron/kronmcp').status, 'check-failed');
});

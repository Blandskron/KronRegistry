import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createKronRegistryHttpServer } from '../src/api/http-server.mjs';
import { readJson } from '../src/io/json-store.mjs';
import { validateJsonSchema } from '../src/schema/validator.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

test('read-only HTTP API conforms to OpenAPI 3.1.0, caching (ETag/304), security headers, and static fallback parity', async () => {
  const server = await createKronRegistryHttpServer(repoRoot);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;

  try {
    const resolutionSchema = await readJson(
      path.join(repoRoot, 'schemas', 'v1', 'resolution-plan.schema.json'),
    );

    // 1. Health & OpenAPI 3.1.0
    const healthRes = await fetch(`${origin}/api/v1/health`);
    assert.equal(healthRes.status, 200);
    assert.equal(healthRes.headers.get('cache-control'), 'no-store');
    assert.equal(healthRes.headers.get('x-content-type-options'), 'nosniff');
    assert.ok(healthRes.headers.get('content-security-policy').includes("default-src 'self'"));
    const health = await healthRes.json();
    assert.equal(health.status, 'ok');
    assert.equal(health.components, 26);
    assert.equal(health.blueprints, 11);

    const openApiRes = await fetch(`${origin}/api/v1/openapi.json`);
    assert.equal(openApiRes.status, 200);
    const openApi = await openApiRes.json();
    assert.equal(openApi.openapi, '3.1.0');
    assert.ok(openApi.paths['/api/v1/components']);
    assert.ok(openApi.paths['/api/v1/resolve']);
    assert.ok(openApi.paths['/api/v1/blueprints/{namespace}/{name}']);

    // 2. ETag + 304 Not Modified caching behavior
    const firstCompRes = await fetch(
      `${origin}/api/v1/components?capability=identity.oidc.provider&installable=true`,
    );
    assert.equal(firstCompRes.status, 200);
    assert.equal(firstCompRes.headers.get('cache-control'), 'public, max-age=300');
    const etag = firstCompRes.headers.get('etag');
    assert.ok(etag && etag.startsWith('"'));
    const compData = await firstCompRes.json();
    assert.equal(compData.total, 2);
    assert.deepEqual(
      compData.matches.map((m) => m.id).sort(),
      ['cl.blandskron/kroniam', 'org.keycloak/keycloak'],
    );

    const cachedRes = await fetch(
      `${origin}/api/v1/components?capability=identity.oidc.provider&installable=true`,
      { headers: { 'If-None-Match': etag } },
    );
    assert.equal(cachedRes.status, 304);

    // 3. Single component 200 + 404 RFC 9457 Problem Details
    const agnaraRes = await fetch(`${origin}/api/v1/components/cl.blandskron/agnara`);
    assert.equal(agnaraRes.status, 200);
    assert.equal((await agnaraRes.json()).versioning.latestStable, '1.0.4');

    const notFoundRes = await fetch(`${origin}/api/v1/components/org.example/missing`);
    assert.equal(notFoundRes.status, 404);
    assert.ok(notFoundRes.headers.get('content-type').includes('application/problem+json'));
    const problem = await notFoundRes.json();
    assert.equal(problem.status, 404);
    assert.equal(problem.code, 'COMPONENT_NOT_FOUND');

    // 4. Resolve endpoint conforms to resolution-plan.schema.json + 400 when missing param
    const resolveRes = await fetch(
      `${origin}/api/v1/resolve?components=cl.blandskron/kronrag&includeOptional=true&strictInstallable=true`,
    );
    assert.equal(resolveRes.status, 200);
    const plan = await resolveRes.json();
    assert.equal(plan.ok, true);
    assert.deepEqual(validateJsonSchema(plan, resolutionSchema), []);

    const badResolveRes = await fetch(`${origin}/api/v1/resolve`);
    assert.equal(badResolveRes.status, 400);

    // 5. Blueprint retrieval & live evaluation
    const bpEvalRes = await fetch(
      `${origin}/api/v1/blueprints/cl.blandskron/authenticated-rag-service?evaluate=true`,
    );
    assert.equal(bpEvalRes.status, 200);
    const bpEval = await bpEvalRes.json();
    assert.equal(bpEval.ok, true);
    assert.equal(bpEval.slotBindings.length, 2);

    // 6. Capabilities, categories, compatibility, graph, discovery
    assert.equal((await fetch(`${origin}/api/v1/capabilities?domain=identity-access`)).status, 200);
    assert.equal((await fetch(`${origin}/api/v1/categories`)).status, 200);
    assert.equal((await fetch(`${origin}/api/v1/compatibility`)).status, 200);
    const graphRes = await fetch(`${origin}/api/v1/graph`);
    assert.equal(graphRes.status, 200);
    assert.ok((await graphRes.json()).edgeCount >= 200);
    assert.equal((await fetch(`${origin}/api/v1/discovery`)).status, 200);

    // 7. Read-only enforcement: POST must return 405
    const postRes = await fetch(`${origin}/api/v1/components`, { method: 'POST' });
    assert.equal(postRes.status, 405);
    assert.ok(postRes.headers.get('content-type').includes('application/problem+json'));

    // 8. Static portal & JSON fallback parity on same origin
    const portalRes = await fetch(`${origin}/`);
    assert.equal(portalRes.status, 200);
    assert.ok(portalRes.headers.get('content-type').includes('text/html'));

    const staticIndexRes = await fetch(`${origin}/registry/v1/index.json`);
    assert.equal(staticIndexRes.status, 200);
    assert.equal((await staticIndexRes.json()).componentCount, 26);

    // 9. Concurrent read burst (50 parallel requests)
    const burst = await Promise.all(
      Array.from({ length: 50 }, (_, i) =>
        fetch(i % 2 === 0 ? `${origin}/api/v1/components` : `${origin}/api/v1/blueprints`),
      ),
    );
    assert.ok(burst.every((res) => res.status === 200));

    // 10. PEP 440 comma SemVer ranges in /api/v1/resolve and blueprint bind + validationStatus filter
    const pep440Resolve = await fetch(
      `${origin}/api/v1/resolve?components=${encodeURIComponent('cl.blandskron/agnara@>=1.0.4,<1.1,cl.blandskron/kroniam@>=1.0.0,<2.0.0')}`,
    );
    assert.equal(pep440Resolve.status, 200);
    const pep440Plan = await pep440Resolve.json();
    assert.equal(pep440Plan.ok, true, JSON.stringify(pep440Plan.conflicts));
    assert.equal(pep440Plan.installOrder.length, 2);

    const pep440Bind = await fetch(
      `${origin}/api/v1/blueprints/cl.blandskron/authenticated-rag-service?evaluate=true&bind=${encodeURIComponent('identity-provider=org.keycloak/keycloak@>=26.0.0,<27.0.0')}`,
    );
    assert.equal(pep440Bind.status, 200);
    assert.equal((await pep440Bind.json()).ok, true);

    const valStatusRes = await fetch(`${origin}/api/v1/components?validationStatus=verified`);
    assert.equal(valStatusRes.status, 200);
    assert.equal((await valStatusRes.json()).total, 24);

    // 11. Malformed percent-encoding returns 400 RFC 9457 Problem Details instead of crashing
    const badUriRes = await fetch(`${origin}/%E0%A4%A`);
    assert.equal(badUriRes.status, 400);
    assert.ok(badUriRes.headers.get('content-type').includes('application/problem+json'));
    const badUriProblem = await badUriRes.json();
    assert.equal(badUriProblem.code, 'INVALID_URI');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('createKronRegistryHttpServer defaults rootDir to bundled PACKAGE_ROOT when omitted', async () => {
  const defaultServer = await createKronRegistryHttpServer();
  await new Promise((resolve) => defaultServer.listen(0, '127.0.0.1', resolve));
  try {
    const res = await fetch(`http://127.0.0.1:${defaultServer.address().port}/api/v1/health`);
    assert.equal(res.status, 200);
    assert.equal((await res.json()).components, 26);
  } finally {
    await new Promise((resolve) => defaultServer.close(resolve));
  }
});

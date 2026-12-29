import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { REGISTRY_METADATA } from '../config/paths.mjs';

const STATIC_PUBLIC_PREFIXES = ['.well-known/', 'schemas/', 'catalog/', 'registry/', 'portal/', 'api/'];
const STATIC_PUBLIC_FILES = new Set(['index.html', 'llms.txt', '.nojekyll']);

const CONTENT_TYPES = Object.freeze({
  '.json': 'application/json; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
});

function isAllowedPublicPath(relPosix) {
  if (relPosix.includes('..') || relPosix.startsWith('/')) return false;
  if (STATIC_PUBLIC_FILES.has(relPosix)) return true;
  return STATIC_PUBLIC_PREFIXES.some((prefix) => relPosix.startsWith(prefix));
}

function createStaticHandler(rootDir) {
  const resolvedRoot = path.resolve(rootDir);

  return async (req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Method Not Allowed');
      return;
    }

    const parsedUrl = new URL(req.url ?? '/', 'http://127.0.0.1');
    let relPosix;
    try {
      relPosix = decodeURIComponent(parsedUrl.pathname).replace(/^\/+/, '');
    } catch {
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Bad Request');
      return;
    }

    if (!isAllowedPublicPath(relPosix)) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }

    const absolutePath = path.resolve(resolvedRoot, relPosix);
    const relCheck = path.relative(resolvedRoot, absolutePath);
    if (relCheck === '' || relCheck.startsWith('..') || path.isAbsolute(relCheck)) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Forbidden');
      return;
    }

    try {
      const content = await fs.readFile(absolutePath);
      const ext = path.extname(absolutePath).toLowerCase();
      const contentType = CONTENT_TYPES[ext] ?? 'application/octet-stream';
      res.writeHead(200, {
        'Content-Type': contentType,
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'public, max-age=300',
      });
      res.end(req.method === 'HEAD' ? undefined : content);
    } catch {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
    }
  };
}

function mapCanonicalUrlToRelative(url, baseUrl) {
  if (!url.startsWith(baseUrl)) return null;
  return url.slice(baseUrl.length);
}

/**
 * Starts an ephemeral loopback static HTTP server mirroring GitHub Pages paths and
 * verifies 200 OK, Content-Type, JSON parseability, CORS header, and link integrity.
 */
export async function runStaticSmokeCheck(rootDir, options = {}) {
  const baseUrl = options.baseUrl ?? REGISTRY_METADATA.baseUrl;
  const server = http.createServer(createStaticHandler(rootDir));

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });

  const address = server.address();
  const origin = `http://127.0.0.1:${address.port}`;
  const errors = [];
  const checkedPaths = [];

  async function fetchPath(relPath, expectType = 'json') {
    const targetUrl = `${origin}/${relPath}`;
    const response = await fetch(targetUrl);
    checkedPaths.push({ path: `/${relPath}`, status: response.status });

    if (response.status !== 200) {
      errors.push(`GET /${relPath}: expected HTTP 200, got ${response.status}`);
      return null;
    }

    const cors = response.headers.get('access-control-allow-origin');
    if (cors !== '*') {
      errors.push(`GET /${relPath}: missing Access-Control-Allow-Origin: * header`);
    }

    const contentType = response.headers.get('content-type') ?? '';
    const body = await response.text();

    if (expectType === 'json') {
      if (!contentType.includes('application/json')) {
        errors.push(`GET /${relPath}: expected application/json Content-Type, got "${contentType}"`);
      }
      try {
        return JSON.parse(body);
      } catch (error) {
        errors.push(`GET /${relPath}: invalid JSON payload (${error.message})`);
        return null;
      }
    }

    if (expectType === 'html' && !contentType.includes('text/html')) {
      errors.push(`GET /${relPath}: expected text/html Content-Type, got "${contentType}"`);
    } else if (expectType === 'css' && !contentType.includes('text/css')) {
      errors.push(`GET /${relPath}: expected text/css Content-Type, got "${contentType}"`);
    } else if (expectType === 'js' && !contentType.includes('text/javascript')) {
      errors.push(`GET /${relPath}: expected text/javascript Content-Type, got "${contentType}"`);
    } else if (expectType === 'text' && !contentType.includes('text/plain')) {
      errors.push(`GET /${relPath}: expected text/plain Content-Type, got "${contentType}"`);
    }
    return body;
  }

  try {
    // 1. Verify .well-known/kronregistry.json
    const discovery = await fetchPath('.well-known/kronregistry.json', 'json');
    if (!discovery) {
      return { ok: false, checked: checkedPaths.length, checkedPaths, errors };
    }

    // 2. Verify all declared discovery endpoints & schema URLs
    const jsonEndpoints = [
      discovery.endpoints?.openApi,
      discovery.endpoints?.index,
      discovery.endpoints?.capabilities,
      discovery.endpoints?.categories,
      discovery.endpoints?.searchIndex,
      discovery.endpoints?.compatibility,
      discovery.endpoints?.blueprints,
      discovery.endpoints?.graph,
      discovery.endpoints?.snapshot,
      discovery.endpoints?.revocations,
      discovery.endpoints?.taxonomy,
      ...Object.values(discovery.schemas ?? {}),
    ];

    const fetchedByRel = new Map();
    for (const url of jsonEndpoints) {
      if (typeof url !== 'string') continue;
      const rel = mapCanonicalUrlToRelative(url, baseUrl);
      if (!rel) {
        errors.push(`Discovery URL "${url}" does not share registry baseUrl "${baseUrl}"`);
        continue;
      }
      if (!fetchedByRel.has(rel)) {
        fetchedByRel.set(rel, await fetchPath(rel, 'json'));
      }
    }

    // 2b. Verify static Web Portal assets
    await fetchPath('index.html', 'html');
    await fetchPath('portal/styles.css', 'css');
    await fetchPath('portal/app.js', 'js');

    // 3. Verify llms.txt and every local registry URL it publishes
    const llmsRel = mapCanonicalUrlToRelative(discovery.endpoints?.llmsTxt ?? '', baseUrl);
    if (!llmsRel) {
      errors.push('Discovery endpoints.llmsTxt missing or invalid');
    } else {
      const llmsBody = await fetchPath(llmsRel, 'text');
      if (typeof llmsBody === 'string') {
        const matches = [...llmsBody.matchAll(/\]\((https:\/\/[^)\s]+)\)/g)];
        for (const match of matches) {
          const rel = mapCanonicalUrlToRelative(match[1], baseUrl);
          if (rel && !fetchedByRel.has(rel)) {
            fetchedByRel.set(rel, await fetchPath(rel, rel.endsWith('.json') ? 'json' : 'text'));
          }
        }
      }
    }

    // 4. Verify every component manifest referenced in index.json and search-index.json
    const indexDoc = fetchedByRel.get('registry/v1/index.json');
    if (indexDoc && Array.isArray(indexDoc.components)) {
      for (const component of indexDoc.components) {
        const rel = component.manifestPath;
        const manifest = fetchedByRel.has(rel)
          ? fetchedByRel.get(rel)
          : await fetchPath(rel, 'json');
        fetchedByRel.set(rel, manifest);

        if (manifest && manifest.id !== component.id) {
          errors.push(`GET /${rel}: manifest id "${manifest.id}" does not match index id "${component.id}"`);
        }

        // Verify relative $schema resolves over HTTP as well
        if (manifest && typeof manifest.$schema === 'string' && !manifest.$schema.startsWith('https://')) {
          const schemaRel = path.posix.normalize(path.posix.join(path.posix.dirname(rel), manifest.$schema));
          if (!fetchedByRel.has(schemaRel)) {
            fetchedByRel.set(schemaRel, await fetchPath(schemaRel, 'json'));
          }
        }
      }
    }

    // 5. Verify every blueprint referenced in blueprints.json
    const blueprintsDoc = fetchedByRel.get('registry/v1/blueprints.json');
    if (blueprintsDoc && Array.isArray(blueprintsDoc.blueprints)) {
      for (const bp of blueprintsDoc.blueprints) {
        const rel = bp.blueprintPath;
        const blueprint = fetchedByRel.has(rel)
          ? fetchedByRel.get(rel)
          : await fetchPath(rel, 'json');
        fetchedByRel.set(rel, blueprint);

        if (blueprint && blueprint.id !== bp.id) {
          errors.push(`GET /${rel}: blueprint id "${blueprint.id}" does not match index id "${bp.id}"`);
        }

        if (blueprint && typeof blueprint.$schema === 'string' && !blueprint.$schema.startsWith('https://')) {
          const schemaRel = path.posix.normalize(path.posix.join(path.posix.dirname(rel), blueprint.$schema));
          if (!fetchedByRel.has(schemaRel)) {
            fetchedByRel.set(schemaRel, await fetchPath(schemaRel, 'json'));
          }
        }
      }
    }

    // 6. Verify search-index.json & compatibility.json component count parity
    const searchDoc = fetchedByRel.get('registry/v1/search-index.json');
    const compatDoc = fetchedByRel.get('registry/v1/compatibility.json');
    if (indexDoc && searchDoc && indexDoc.componentCount !== searchDoc.documentCount) {
      errors.push(
        `Count mismatch: index.json has ${indexDoc.componentCount} components, search-index.json has ${searchDoc.documentCount}`,
      );
    }
    if (indexDoc && compatDoc && indexDoc.componentCount !== compatDoc.componentCount) {
      errors.push(
        `Count mismatch: index.json has ${indexDoc.componentCount} components, compatibility.json has ${compatDoc.componentCount}`,
      );
    }

    // 6. Verify path traversal / non-public source files are not served (must return 404)
    const blockedRes = await fetch(`${origin}/package.json`);
    if (blockedRes.status !== 404) {
      errors.push(`GET /package.json: expected HTTP 404 for non-public file, got ${blockedRes.status}`);
    }
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }

  return {
    ok: errors.length === 0,
    checked: checkedPaths.length,
    checkedPaths,
    errors,
  };
}

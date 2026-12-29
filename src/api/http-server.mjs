import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { evaluateBlueprint } from '../application/blueprint-resolver.mjs';
import { querySearchIndex } from '../application/query-engine.mjs';
import { loadCanonicalCatalog } from '../application/registry-builder.mjs';
import { resolveComponentStack } from '../application/resolver.mjs';
import { createRegistryPaths, REGISTRY_METADATA } from '../config/paths.mjs';
import { readJson } from '../io/json-store.mjs';

const DEFAULT_PACKAGE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const COMPONENT_COMMA_SPLIT_REGEX =
  /,(?=\s*[a-z0-9]+(?:-[a-z0-9]+)*(?:\.[a-z0-9]+(?:-[a-z0-9]+)*)+\/)/i;
const BIND_COMMA_SPLIT_REGEX = /,(?=\s*[a-z0-9]+(?:-[a-z0-9]+)*\s*=)/i;

const STATIC_PUBLIC_PREFIXES = ['.well-known/', 'schemas/', 'catalog/', 'registry/', 'portal/', 'api/'];
const STATIC_PUBLIC_FILES = new Set(['index.html', 'llms.txt', '.nojekyll']);

const CONTENT_TYPES = Object.freeze({
  '.json': 'application/json; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
});

const SECURITY_HEADERS = Object.freeze({
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
});

function parseBooleanParam(value) {
  if (value === 'true' || value === '1') return true;
  if (value === 'false' || value === '0') return false;
  return undefined;
}

function makeEtag(buffer) {
  const digest = crypto.createHash('sha256').update(buffer).digest('hex').slice(0, 16);
  return `"${digest}"`;
}

function isAllowedStaticPath(relPosix) {
  if (relPosix.includes('..') || relPosix.startsWith('/')) return false;
  if (STATIC_PUBLIC_FILES.has(relPosix)) return true;
  return STATIC_PUBLIC_PREFIXES.some((prefix) => relPosix.startsWith(prefix));
}

function sendProblem(req, res, status, title, detail, code) {
  const payload = Buffer.from(
    `${JSON.stringify({ type: 'about:blank', title, status, detail, code }, null, 2)}\n`,
    'utf8',
  );
  res.writeHead(status, {
    ...SECURITY_HEADERS,
    'Content-Type': 'application/problem+json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Cache-Control': 'no-store',
    'Content-Length': payload.length,
  });
  res.end(req.method === 'HEAD' ? undefined : payload);
}

function sendJson(req, res, status, data, cacheControl = 'public, max-age=300') {
  const payload = Buffer.from(`${JSON.stringify(data, null, 2)}\n`, 'utf8');
  const etag = makeEtag(payload);
  const ifNoneMatch = req.headers['if-none-match'];

  if (status === 200 && ifNoneMatch && ifNoneMatch.trim() === etag) {
    res.writeHead(304, {
      ...SECURITY_HEADERS,
      ETag: etag,
      'Cache-Control': cacheControl,
      'Access-Control-Allow-Origin': '*',
    });
    res.end();
    return;
  }

  res.writeHead(status, {
    ...SECURITY_HEADERS,
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Cache-Control': cacheControl,
    ETag: etag,
    'Content-Length': payload.length,
  });
  res.end(req.method === 'HEAD' ? undefined : payload);
}

function isPathInsideRoot(resolvedRoot, candidatePath) {
  const rel = path.relative(resolvedRoot, candidatePath);
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

function splitComponentQueryList(rawValues) {
  return rawValues
    .flatMap((v) => String(v).split(COMPONENT_COMMA_SPLIT_REGEX))
    .map((v) => v.trim())
    .filter(Boolean);
}

function splitBindQueryList(rawValues) {
  return rawValues
    .flatMap((v) => String(v).split(BIND_COMMA_SPLIT_REGEX))
    .map((v) => v.trim())
    .filter(Boolean);
}

/**
 * Creates a stateless, read-only Node.js HTTP server backed directly by KronRegistry's
 * static projections and canonical JSON files (zero database, zero third-party deps).
 */
export async function createKronRegistryHttpServer(rootDir = DEFAULT_PACKAGE_ROOT) {
  const resolvedRoot = path.resolve(rootDir ?? DEFAULT_PACKAGE_ROOT);
  const paths = createRegistryPaths(resolvedRoot);

  const [
    { manifestRecords, blueprintRecords },
    searchIndex,
    capabilitiesIndex,
    categoriesIndex,
    compatibilityIndex,
    blueprintsIndex,
    graphIndex,
    discoveryDoc,
    openApiDoc,
  ] = await Promise.all([
    loadCanonicalCatalog(resolvedRoot),
    readJson(paths.searchIndexFile),
    readJson(paths.capabilitiesFile),
    readJson(paths.categoriesFile),
    readJson(paths.compatibilityFile),
    readJson(paths.blueprintsFile),
    readJson(paths.graphFile),
    readJson(paths.wellKnownFile),
    readJson(paths.openApiFile),
  ]);

  const manifestById = new Map(manifestRecords.map((record) => [record.manifest.id, record]));
  const blueprintById = new Map(blueprintRecords.map((record) => [record.blueprint.id, record]));

  const server = http.createServer(async (req, res) => {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, If-None-Match',
      });
      res.end();
      return;
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      sendProblem(
        req,
        res,
        405,
        'Method Not Allowed',
        'KronRegistry HTTP API is strictly read-only; only GET, HEAD, and OPTIONS are supported.',
        'METHOD_NOT_ALLOWED',
      );
      return;
    }

    const urlObj = new URL(req.url ?? '/', 'http://127.0.0.1');
    let pathname;
    try {
      pathname = decodeURIComponent(urlObj.pathname);
    } catch {
      sendProblem(
        req,
        res,
        400,
        'Bad Request',
        'Malformed percent-encoding in request URI.',
        'INVALID_URI',
      );
      return;
    }
    const params = urlObj.searchParams;

    // 1. Dynamic read-only /api/v1/* routes
    if (pathname === '/api/v1/health') {
      sendJson(
        req,
        res,
        200,
        {
          status: 'ok',
          schemaVersion: REGISTRY_METADATA.schemaVersion,
          apiVersion: openApiDoc.info.version,
          components: manifestRecords.length,
          blueprints: blueprintRecords.length,
        },
        'no-store',
      );
      return;
    }

    if (pathname === '/api/v1/openapi.json') {
      sendJson(req, res, 200, openApiDoc);
      return;
    }

    if (pathname === '/api/v1/discovery') {
      sendJson(req, res, 200, discoveryDoc);
      return;
    }

    if (pathname === '/api/v1/components') {
      const limitRaw = params.get('limit');
      const limit = limitRaw ? Number.parseInt(limitRaw, 10) : undefined;
      const result = querySearchIndex(searchIndex, {
        q: params.get('q') ?? undefined,
        category: params.getAll('category'),
        capability: params.getAll('capability'),
        lifecycle: params.getAll('lifecycle'),
        license: params.getAll('license'),
        protocol: params.getAll('protocol'),
        runtime: params.getAll('runtime'),
        distribution: params.getAll('distribution'),
        platform: params.getAll('platform'),
        validationStatus: [
          ...params.getAll('validationStatus'),
          ...params.getAll('validation'),
        ],
        tag: params.getAll('tag'),
        standard: params.getAll('standard'),
        componentType: params.getAll('componentType'),
        namespace: params.getAll('namespace'),
        installable: parseBooleanParam(params.get('installable')),
        standalone: parseBooleanParam(params.get('standalone')),
        ecosystemIndependent: parseBooleanParam(params.get('ecosystemIndependent')),
        externalAudit: parseBooleanParam(params.get('externalAudit')),
        hasDigest: parseBooleanParam(params.get('hasDigest')),
        ...(Number.isInteger(limit) && limit > 0 ? { limit } : {}),
      });
      sendJson(req, res, 200, result);
      return;
    }

    const compMatch = /^\/api\/v1\/components\/([^/]+)\/([^/]+)$/.exec(pathname);
    if (compMatch) {
      const id = `${compMatch[1]}/${compMatch[2]}`;
      const record = manifestById.get(id);
      if (!record) {
        sendProblem(req, res, 404, 'Not Found', `Component "${id}" not found.`, 'COMPONENT_NOT_FOUND');
        return;
      }
      sendJson(req, res, 200, record.manifest);
      return;
    }

    if (pathname === '/api/v1/capabilities') {
      const domain = params.get('domain');
      if (!domain) {
        sendJson(req, res, 200, capabilitiesIndex);
        return;
      }
      const wanted = domain.toLowerCase();
      const filtered = (capabilitiesIndex.capabilities ?? []).filter(
        (item) => item.domain.toLowerCase() === wanted,
      );
      sendJson(req, res, 200, {
        ...capabilitiesIndex,
        capabilityCount: filtered.length,
        capabilities: filtered,
      });
      return;
    }

    if (pathname === '/api/v1/categories') {
      sendJson(req, res, 200, categoriesIndex);
      return;
    }

    if (pathname === '/api/v1/compatibility') {
      sendJson(req, res, 200, compatibilityIndex);
      return;
    }

    if (pathname === '/api/v1/graph') {
      sendJson(req, res, 200, graphIndex);
      return;
    }

    if (pathname === '/api/v1/resolve') {
      const rawComponents = splitComponentQueryList(params.getAll('components'));

      if (rawComponents.length === 0) {
        sendProblem(
          req,
          res,
          400,
          'Bad Request',
          'Query parameter "components" is required (e.g., ?components=cl.blandskron/kronrag).',
          'MISSING_COMPONENTS',
        );
        return;
      }

      const plan = resolveComponentStack(manifestRecords, rawComponents, {
        includeOptional: parseBooleanParam(params.get('includeOptional')) === true,
        strictInstallable: parseBooleanParam(params.get('strictInstallable')) === true,
      });
      sendJson(req, res, 200, plan);
      return;
    }

    if (pathname === '/api/v1/blueprints') {
      sendJson(req, res, 200, blueprintsIndex);
      return;
    }

    const bpMatch = /^\/api\/v1\/blueprints\/([^/]+)\/([^/]+)$/.exec(pathname);
    if (bpMatch) {
      const id = `${bpMatch[1]}/${bpMatch[2]}`;
      const record = blueprintById.get(id);
      if (!record) {
        sendProblem(req, res, 404, 'Not Found', `Blueprint "${id}" not found.`, 'BLUEPRINT_NOT_FOUND');
        return;
      }

      if (parseBooleanParam(params.get('evaluate')) === true) {
        const slotOverrides = {};
        for (const trimmed of splitBindQueryList(params.getAll('bind'))) {
          if (!trimmed) continue;
          const eq = trimmed.indexOf('=');
          if (eq === -1) {
            sendProblem(
              req,
              res,
              400,
              'Bad Request',
              `Invalid bind parameter "${trimmed}" (expected slotId=componentId[@range]).`,
              'INVALID_BIND',
            );
            return;
          }
          slotOverrides[trimmed.slice(0, eq).trim()] = trimmed.slice(eq + 1).trim();
        }
        const evalReport = evaluateBlueprint(record, manifestRecords, {
          includeOptional: parseBooleanParam(params.get('includeOptional')) === true,
          strictInstallable: parseBooleanParam(params.get('strictInstallable')) !== false,
          strictWiring: parseBooleanParam(params.get('strictWiring')) === true,
          includeLockfile: parseBooleanParam(params.get('lockfile')) === true,
          slotOverrides,
        });
        sendJson(req, res, 200, evalReport);
        return;
      }

      sendJson(req, res, 200, record.blueprint);
      return;
    }

    // 2. Static portal + static JSON registry fallback
    const relPosix = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    if (!isAllowedStaticPath(relPosix)) {
      sendProblem(req, res, 404, 'Not Found', `Path "${pathname}" does not exist.`, 'NOT_FOUND');
      return;
    }

    const absolutePath = path.resolve(resolvedRoot, relPosix);
    if (!isPathInsideRoot(resolvedRoot, absolutePath)) {
      sendProblem(req, res, 403, 'Forbidden', 'Access denied.', 'FORBIDDEN');
      return;
    }

    try {
      const content = await fs.readFile(absolutePath);
      const ext = path.extname(absolutePath).toLowerCase();
      const etag = makeEtag(content);
      const ifNoneMatch = req.headers['if-none-match'];
      if (ifNoneMatch && ifNoneMatch.trim() === etag) {
        res.writeHead(304, {
          ...SECURITY_HEADERS,
          ETag: etag,
          'Cache-Control': 'public, max-age=300',
          'Access-Control-Allow-Origin': '*',
        });
        res.end();
        return;
      }

      res.writeHead(200, {
        ...SECURITY_HEADERS,
        'Content-Type': CONTENT_TYPES[ext] ?? 'application/octet-stream',
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'public, max-age=300',
        ETag: etag,
        'Content-Length': content.length,
      });
      res.end(req.method === 'HEAD' ? undefined : content);
    } catch {
      sendProblem(req, res, 404, 'Not Found', `Path "${pathname}" does not exist.`, 'NOT_FOUND');
    }
  });

  return server;
}

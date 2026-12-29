import path from 'node:path';
import { createRegistryPaths } from '../config/paths.mjs';
import { validateContributionSubmission } from '../domain/verification-rules.mjs';
import { readJson } from '../io/json-store.mjs';
import { validateJsonSchema } from '../schema/validator.mjs';

function isSafeFederationUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }
  if (parsed.protocol === 'https:') return true;
  return (
    parsed.protocol === 'http:' &&
    (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost')
  );
}

function namespaceAllowed(namespace, allowedNamespaces) {
  for (const allowed of allowedNamespaces) {
    if (allowed === '*') return true;
    if (namespace === allowed || namespace.startsWith(`${allowed}.`)) return true;
  }
  return false;
}

async function fetchJsonChecked(url, fetchImpl) {
  const response = await fetchImpl(url, {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} fetching ${url}`);
  }
  return response.json();
}

function deriveSiteBasePrefix(discoveryUrlObj) {
  const pathname = discoveryUrlObj.pathname;
  const wellKnownIdx = pathname.indexOf('/.well-known/');
  if (wellKnownIdx !== -1) {
    return `${discoveryUrlObj.origin}${pathname.slice(0, wellKnownIdx + 1)}`;
  }
  const lastSlash = pathname.lastIndexOf('/');
  const dirPath = lastSlash >= 0 ? pathname.slice(0, lastSlash + 1) : '/';
  return `${discoveryUrlObj.origin}${dirPath}`;
}

async function loadSourceDiscoveryAndManifests(registryDef, schemas, options) {
  const fetchImpl = options.fetch ?? globalThis.fetch;

  if (registryDef.localPath) {
    const baseDir = options.baseDir ? path.resolve(options.baseDir, registryDef.localPath) : path.resolve(registryDef.localPath);
    const discovery = await readJson(path.join(baseDir, '.well-known', 'kronregistry.json'));
    const discErrors = validateJsonSchema(discovery, schemas.discoverySchema);
    if (discErrors.length > 0) {
      throw new Error(`Invalid discovery document: ${discErrors.join('; ')}`);
    }

    const index = await readJson(path.join(baseDir, 'registry', 'v1', 'index.json'));
    const idxErrors = validateJsonSchema(index, schemas.indexSchema);
    if (idxErrors.length > 0) {
      throw new Error(`Invalid index document: ${idxErrors.join('; ')}`);
    }

    const manifests = [];
    for (const summary of index.components ?? []) {
      const manifest = await readJson(path.join(baseDir, summary.manifestPath));
      manifests.push({ summary, manifest });
    }
    return { discovery, index, manifests };
  }

  if (!registryDef.discoveryUrl || !isSafeFederationUrl(registryDef.discoveryUrl)) {
    throw new Error(
      `Invalid discoveryUrl "${registryDef.discoveryUrl}": must use https:// (or loopback for local tests)`,
    );
  }

  const discoveryUrlObj = new URL(registryDef.discoveryUrl);
  const siteBasePrefix = deriveSiteBasePrefix(discoveryUrlObj);
  const discovery = await fetchJsonChecked(registryDef.discoveryUrl, fetchImpl);
  const discErrors = validateJsonSchema(discovery, schemas.discoverySchema);
  if (discErrors.length > 0) {
    throw new Error(`Invalid discovery document: ${discErrors.join('; ')}`);
  }

  // Derive fetchable URLs strictly inside the discovery base prefix (supports root mirrors and GitHub Pages subpaths)
  const declaredBase = discovery.registry.baseUrl.endsWith('/')
    ? discovery.registry.baseUrl
    : `${discovery.registry.baseUrl}/`;
  function resolveInSitePrefix(canonicalUrl, fallbackRelative) {
    const rawRel =
      typeof canonicalUrl === 'string' && canonicalUrl.startsWith(declaredBase)
        ? canonicalUrl.slice(declaredBase.length)
        : fallbackRelative;
    const rel = String(rawRel).replace(/^\/+/, '');
    if (rel.includes('..') || rel.includes('://')) {
      throw new Error(`Unsafe relative path "${rawRel}"`);
    }
    const resolved = new URL(rel, siteBasePrefix).toString();
    if (!resolved.startsWith(siteBasePrefix)) {
      throw new Error(`Cross-origin or out-of-prefix path "${resolved}" outside "${siteBasePrefix}"`);
    }
    return resolved;
  }

  const indexUrl = resolveInSitePrefix(discovery.endpoints.index, 'registry/v1/index.json');
  const index = await fetchJsonChecked(indexUrl, fetchImpl);
  const idxErrors = validateJsonSchema(index, schemas.indexSchema);
  if (idxErrors.length > 0) {
    throw new Error(`Invalid index document: ${idxErrors.join('; ')}`);
  }

  const manifests = [];
  for (const summary of index.components ?? []) {
    const manifestUrl = resolveInSitePrefix(summary.manifestUrl, summary.manifestPath);
    const manifest = await fetchJsonChecked(manifestUrl, fetchImpl);
    manifests.push({ summary, manifest });
  }

  return { discovery, index, manifests };
}

/**
 * Loads and aggregates multiple independent KronRegistry-compatible static catalogs
 * with strict JSON Schema validation, namespace isolation, priority collision resolution,
 * and fault quarantine for untrusted or malformed remote registries.
 */
export async function loadFederatedCatalog(rootDir, federationConfig, options = {}) {
  const paths = createRegistryPaths(rootDir);
  const [federationSchema, discoverySchema, indexSchema, componentSchema] = await Promise.all([
    readJson(paths.federationSchema),
    readJson(paths.discoverySchema),
    readJson(paths.indexSchema),
    readJson(paths.componentSchema),
  ]);

  const configErrors = validateJsonSchema(federationConfig, federationSchema);
  if (configErrors.length > 0) {
    return {
      schemaVersion: '1.0.0',
      ok: false,
      federationId: federationConfig?.federationId ?? null,
      registryReports: [],
      componentCount: 0,
      components: [],
      quarantined: [],
      diagnostics: configErrors.map((msg) => ({ code: 'INVALID_FEDERATION_CONFIG', message: msg })),
    };
  }

  const enabledRegistries = (federationConfig.registries ?? [])
    .filter((reg) => reg.enabled !== false)
    .sort((a, b) => (a.priority !== b.priority ? a.priority - b.priority : a.id.localeCompare(b.id)));

  const schemas = { discoverySchema, indexSchema, componentSchema };
  const mergedById = new Map();
  const registryReports = [];
  const quarantined = [];
  const diagnostics = [];

  for (const reg of enabledRegistries) {
    if (!reg.discoveryUrl && !reg.localPath) {
      const msg = `Registry "${reg.id}" must declare either discoveryUrl or localPath`;
      registryReports.push({ id: reg.id, trustTier: reg.trustTier, status: 'quarantined', accepted: 0, rejected: 0, error: msg });
      diagnostics.push({ code: 'REGISTRY_CONFIG_ERROR', registryId: reg.id, message: msg });
      continue;
    }

    let loaded;
    try {
      loaded = await loadSourceDiscoveryAndManifests(reg, schemas, options);
    } catch (error) {
      registryReports.push({
        id: reg.id,
        trustTier: reg.trustTier,
        status: 'quarantined',
        accepted: 0,
        rejected: 0,
        error: error.message,
      });
      diagnostics.push({
        code: 'REGISTRY_LOAD_FAILED',
        registryId: reg.id,
        message: `Isolated registry "${reg.id}": ${error.message}`,
      });
      continue;
    }

    let accepted = 0;
    let rejected = 0;

    for (const { summary, manifest } of loaded.manifests) {
      const schemaErrors = validateJsonSchema(manifest, componentSchema);
      if (schemaErrors.length > 0) {
        rejected += 1;
        quarantined.push({
          registryId: reg.id,
          componentId: summary?.id ?? manifest?.id ?? 'unknown',
          code: 'SCHEMA_INVALID',
          reasons: schemaErrors,
        });
        diagnostics.push({
          code: 'SCHEMA_INVALID',
          registryId: reg.id,
          message: `Rejected "${summary?.id ?? 'unknown'}" from "${reg.id}": ${schemaErrors[0]}`,
        });
        continue;
      }

      if (!namespaceAllowed(manifest.namespace, reg.allowedNamespaces)) {
        rejected += 1;
        quarantined.push({
          registryId: reg.id,
          componentId: manifest.id,
          code: 'NAMESPACE_VIOLATION',
          reasons: [
            `Namespace "${manifest.namespace}" is not permitted by allowedNamespaces [${reg.allowedNamespaces.join(', ')}]`,
          ],
        });
        diagnostics.push({
          code: 'NAMESPACE_VIOLATION',
          registryId: reg.id,
          message: `Blocked namespace hijacking attempt: "${reg.id}" tried to publish "${manifest.id}" outside allowedNamespaces`,
        });
        continue;
      }

      const submissionCheck = validateContributionSubmission(
        manifest,
        `${reg.id}:${manifest.id}`,
        { ...(options.registryPolicy ? { registryPolicy: options.registryPolicy } : {}) },
      );
      if (!submissionCheck.ok) {
        rejected += 1;
        quarantined.push({
          registryId: reg.id,
          componentId: manifest.id,
          code: 'VERIFICATION_FAILED',
          reasons: submissionCheck.errors,
        });
        diagnostics.push({
          code: 'VERIFICATION_FAILED',
          registryId: reg.id,
          message: `Rejected "${manifest.id}" from "${reg.id}": ${submissionCheck.errors.join('; ')}`,
        });
        continue;
      }

      if (mergedById.has(manifest.id)) {
        const winner = mergedById.get(manifest.id).provenance.sourceRegistryId;
        rejected += 1;
        diagnostics.push({
          code: 'NAMESPACE_COLLISION',
          registryId: reg.id,
          message: `Skipped duplicate "${manifest.id}" from lower-priority registry "${reg.id}" (already provided by "${winner}")`,
        });
        continue;
      }

      accepted += 1;
      mergedById.set(manifest.id, {
        ...summary,
        manifest,
        provenance: {
          sourceRegistryId: reg.id,
          sourceRegistryName: reg.name,
          trustTier: reg.trustTier,
          priority: reg.priority,
        },
      });
    }

    registryReports.push({
      id: reg.id,
      trustTier: reg.trustTier,
      status: rejected > 0 && accepted === 0 ? 'quarantined' : 'active',
      accepted,
      rejected,
      error: null,
    });
  }

  const components = [...mergedById.values()].sort((a, b) => a.id.localeCompare(b.id));

  return {
    schemaVersion: '1.0.0',
    ok: registryReports.some((r) => r.status === 'active'),
    federationId: federationConfig.federationId,
    registryReports,
    componentCount: components.length,
    components,
    quarantined,
    diagnostics,
  };
}

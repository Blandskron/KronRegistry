import fs from 'node:fs/promises';
import path from 'node:path';
import { createRegistryPaths } from '../config/paths.mjs';
import { validateInterfacesAndFreshness } from '../domain/rules.mjs';
import { classifyTrustLevel, lintManifestSecurity } from '../domain/security-linter.mjs';
import { validateContributionSubmission } from '../domain/verification-rules.mjs';
import { fileExists, readJson, readText } from '../io/json-store.mjs';
import { validateJsonSchema } from '../schema/validator.mjs';
import { verifySnapshotSignature, verifySnapshotTarget } from './trust-snapshot.mjs';

const DEFAULT_TIMEOUT_MS = 10000;
const DEFAULT_MAX_INDEX_BYTES = 10 * 1024 * 1024;
const DEFAULT_MAX_MANIFEST_BYTES = 2 * 1024 * 1024;
const DEFAULT_CONCURRENCY = 6;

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

async function readBoundedText(response, maxBytes, url) {
  const contentLength = response.headers?.get?.('content-length');
  if (contentLength && Number.parseInt(contentLength, 10) > maxBytes) {
    throw new Error(`Response from ${url} exceeds byte limit (${contentLength} > ${maxBytes})`);
  }

  if (response.body && typeof response.body.getReader === 'function') {
    const reader = response.body.getReader();
    const chunks = [];
    let total = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new Error(`Response from ${url} exceeded byte limit (${maxBytes} bytes)`);
      }
      chunks.push(value);
    }
    return Buffer.concat(chunks).toString('utf8');
  }

  const text = await response.text();
  if (Buffer.byteLength(text, 'utf8') > maxBytes) {
    throw new Error(`Response from ${url} exceeded byte limit (${maxBytes} bytes)`);
  }
  return text;
}

async function fetchJsonChecked(url, fetchImpl, opts = {}) {
  const { timeoutMs = DEFAULT_TIMEOUT_MS, maxBytes = DEFAULT_MAX_MANIFEST_BYTES, cache = null } = opts;
  const headers = { Accept: 'application/json' };
  const cached = cache?.get?.(url) ?? null;
  if (cached?.etag) {
    headers['If-None-Match'] = cached.etag;
  }

  const response = await fetchImpl(url, {
    method: 'GET',
    headers,
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (response.status === 304 && cached) {
    return { data: cached.data, rawText: cached.rawText, fromCache: true };
  }

  if (!response.ok) {
    throw new Error(`HTTP ${response.status} fetching ${url}`);
  }

  const rawText = await readBoundedText(response, maxBytes, url);
  const data = JSON.parse(rawText);
  const etag = response.headers?.get?.('etag') ?? null;
  if (cache?.set && etag) {
    cache.set(url, { etag, data, rawText });
  }
  return { data, rawText, fromCache: false };
}

async function mapWithConcurrency(items, limit, worker) {
  const results = new Array(items.length);
  let cursor = 0;

  async function runNext() {
    while (cursor < items.length) {
      const idx = cursor;
      cursor += 1;
      results[idx] = await worker(items[idx], idx);
    }
  }

  const workers = Array.from({ length: Math.min(limit, items.length) }, () => runNext());
  await Promise.all(workers);
  return results;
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

function resolveRelativePath(canonicalUrl, declaredBase, fallbackRelative) {
  const rawRel =
    typeof canonicalUrl === 'string' && canonicalUrl.startsWith(declaredBase)
      ? canonicalUrl.slice(declaredBase.length)
      : fallbackRelative;
  const rel = String(rawRel).replace(/^\/+/, '');
  if (rel.includes('..') || rel.includes('://')) {
    throw new Error(`Unsafe relative path "${rawRel}"`);
  }
  return rel;
}

async function loadSourceDiscoveryAndManifests(registryDef, schemas, options) {
  const fetchImpl = options.fetch ?? globalThis.fetch;
  const timeoutMs = registryDef.timeoutMs ?? options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxManifestBytes = registryDef.maxBytes ?? options.maxManifestBytes ?? DEFAULT_MAX_MANIFEST_BYTES;
  const maxIndexBytes = Math.max(maxManifestBytes, options.maxIndexBytes ?? DEFAULT_MAX_INDEX_BYTES);
  const concurrency = options.concurrency ?? DEFAULT_CONCURRENCY;
  const cache = options.cache ?? null;

  if (registryDef.localPath) {
    const baseDir = options.baseDir
      ? path.resolve(options.baseDir, registryDef.localPath)
      : path.resolve(registryDef.localPath);
    const discovery = await readJson(path.join(baseDir, '.well-known', 'kronregistry.json'));
    const discErrors = validateJsonSchema(discovery, schemas.discoverySchema);
    if (discErrors.length > 0) {
      throw new Error(`Invalid discovery document: ${discErrors.join('; ')}`);
    }

    // Optional TUF-lite snapshot & revocations
    let snapshot = null;
    const snapshotPath = path.join(baseDir, 'registry', 'v1', 'snapshot.json');
    if (await fileExists(snapshotPath)) {
      snapshot = await readJson(snapshotPath);
      const snapErrors = validateJsonSchema(snapshot, schemas.snapshotSchema);
      if (snapErrors.length > 0) {
        throw new Error(`Invalid snapshot document: ${snapErrors.join('; ')}`);
      }
    } else if (registryDef.requireSnapshot || registryDef.requireSignature) {
      throw new Error('Required TUF-lite snapshot.json is missing');
    }

    if (snapshot && (registryDef.publicKeyPem || registryDef.requireSignature)) {
      if (!registryDef.publicKeyPem) {
        throw new Error('requireSignature is true but publicKeyPem was not configured');
      }
      const sigRes = verifySnapshotSignature(snapshot, registryDef.publicKeyPem, {
      referenceDate: options.referenceDate ?? new Date(),
    });
      if (!sigRes.ok) {
        throw new Error(`Snapshot signature invalid: ${sigRes.error}`);
      }
    }

    let revocations = { revocations: [] };
    const revPath = path.join(baseDir, 'registry', 'v1', 'revocations.json');
    if (await fileExists(revPath)) {
      const revRaw = await readText(revPath);
      if (snapshot) {
        const chk = verifySnapshotTarget(snapshot, 'registry/v1/revocations.json', revRaw);
        if (!chk.ok) throw new Error(chk.reason);
      }
      revocations = JSON.parse(revRaw);
      const revErrors = validateJsonSchema(revocations, schemas.revocationsSchema);
      if (revErrors.length > 0) {
        throw new Error(`Invalid revocations document: ${revErrors.join('; ')}`);
      }
    }

    const indexPath = path.join(baseDir, 'registry', 'v1', 'index.json');
    const indexRaw = await readText(indexPath);
    if (snapshot) {
      const chk = verifySnapshotTarget(snapshot, 'registry/v1/index.json', indexRaw);
      if (!chk.ok) throw new Error(chk.reason);
    }
    const index = JSON.parse(indexRaw);
    const idxErrors = validateJsonSchema(index, schemas.indexSchema);
    if (idxErrors.length > 0) {
      throw new Error(`Invalid index document: ${idxErrors.join('; ')}`);
    }

    const manifests = [];
    for (const summary of index.components ?? []) {
      const rawText = await readText(path.join(baseDir, summary.manifestPath));
      if (snapshot) {
        const chk = verifySnapshotTarget(snapshot, summary.manifestPath, rawText);
        if (!chk.ok) {
          manifests.push({ summary, manifest: null, snapshotError: chk.reason });
          continue;
        }
      }
      manifests.push({ summary, manifest: JSON.parse(rawText), snapshotError: null });
    }

    const blueprints = [];
    const bpIndexPath = path.join(baseDir, 'registry', 'v1', 'blueprints.json');
    if (registryDef.includeBlueprints !== false && (await fileExists(bpIndexPath))) {
      const bpIndexRaw = await readText(bpIndexPath);
      const bpIndex = JSON.parse(bpIndexRaw);
      for (const bpSummary of bpIndex.blueprints ?? []) {
        const bpFile = path.join(baseDir, bpSummary.blueprintPath);
        if (await fileExists(bpFile)) {
          const bpRaw = await readText(bpFile);
          if (snapshot) {
            const chk = verifySnapshotTarget(snapshot, bpSummary.blueprintPath, bpRaw);
            if (!chk.ok) continue;
          }
          blueprints.push({ summary: bpSummary, blueprint: JSON.parse(bpRaw) });
        }
      }
    }

    return { discovery, index, manifests, blueprints, snapshot, revocations };
  }

  if (!registryDef.discoveryUrl || !isSafeFederationUrl(registryDef.discoveryUrl)) {
    throw new Error(
      `Invalid discoveryUrl "${registryDef.discoveryUrl}": must use https:// (or loopback for local tests)`,
    );
  }

  const discoveryUrlObj = new URL(registryDef.discoveryUrl);
  const siteBasePrefix = deriveSiteBasePrefix(discoveryUrlObj);
  const { data: discovery } = await fetchJsonChecked(registryDef.discoveryUrl, fetchImpl, {
    timeoutMs,
    maxBytes: maxManifestBytes,
    cache,
  });
  const discErrors = validateJsonSchema(discovery, schemas.discoverySchema);
  if (discErrors.length > 0) {
    throw new Error(`Invalid discovery document: ${discErrors.join('; ')}`);
  }

  const declaredBase = discovery.registry.baseUrl.endsWith('/')
    ? discovery.registry.baseUrl
    : `${discovery.registry.baseUrl}/`;

  function resolveInSitePrefix(canonicalUrl, fallbackRelative) {
    const rel = resolveRelativePath(canonicalUrl, declaredBase, fallbackRelative);
    const resolved = new URL(rel, siteBasePrefix).toString();
    if (!resolved.startsWith(siteBasePrefix)) {
      throw new Error(`Cross-origin or out-of-prefix path "${resolved}" outside "${siteBasePrefix}"`);
    }
    return { rel, url: resolved };
  }

  // Optional / required TUF-lite snapshot.json
  let snapshot = null;
  if (discovery.endpoints?.snapshot || registryDef.requireSnapshot || registryDef.requireSignature) {
    const snapTarget = resolveInSitePrefix(discovery.endpoints?.snapshot, 'registry/v1/snapshot.json');
    try {
      const snapRes = await fetchJsonChecked(snapTarget.url, fetchImpl, {
        timeoutMs,
        maxBytes: maxIndexBytes,
        cache,
      });
      const snapErrors = validateJsonSchema(snapRes.data, schemas.snapshotSchema);
      if (snapErrors.length > 0) {
        throw new Error(`Invalid snapshot document: ${snapErrors.join('; ')}`);
      }
      snapshot = snapRes.data;
    } catch (error) {
      if (registryDef.requireSnapshot || registryDef.requireSignature) {
        throw new Error(`Snapshot fetch/verification failed: ${error.message}`);
      }
    }
  }

  if (snapshot && (registryDef.publicKeyPem || registryDef.requireSignature)) {
    if (!registryDef.publicKeyPem) {
      throw new Error('requireSignature is true but publicKeyPem was not configured');
    }
    const sigRes = verifySnapshotSignature(snapshot, registryDef.publicKeyPem, {
      referenceDate: options.referenceDate ?? new Date(),
    });
    if (!sigRes.ok) {
      throw new Error(`Snapshot signature invalid: ${sigRes.error}`);
    }
  }

  // Optional revocations.json
  let revocations = { revocations: [] };
  if (discovery.endpoints?.revocations) {
    const revTarget = resolveInSitePrefix(discovery.endpoints.revocations, 'registry/v1/revocations.json');
    try {
      const revRes = await fetchJsonChecked(revTarget.url, fetchImpl, {
        timeoutMs,
        maxBytes: maxManifestBytes,
        cache,
      });
      if (snapshot) {
        const chk = verifySnapshotTarget(snapshot, revTarget.rel, revRes.rawText);
        if (!chk.ok) throw new Error(chk.reason);
      }
      const revErrors = validateJsonSchema(revRes.data, schemas.revocationsSchema);
      if (revErrors.length > 0) {
        throw new Error(`Invalid revocations document: ${revErrors.join('; ')}`);
      }
      revocations = revRes.data;
    } catch (error) {
      if (registryDef.requireSnapshot) {
        throw new Error(`Revocations fetch/verification failed: ${error.message}`);
      }
    }
  }

  const indexTarget = resolveInSitePrefix(discovery.endpoints.index, 'registry/v1/index.json');
  const indexRes = await fetchJsonChecked(indexTarget.url, fetchImpl, {
    timeoutMs,
    maxBytes: maxIndexBytes,
    cache,
  });
  if (snapshot) {
    const chk = verifySnapshotTarget(snapshot, indexTarget.rel, indexRes.rawText);
    if (!chk.ok) throw new Error(chk.reason);
  }
  const index = indexRes.data;
  const idxErrors = validateJsonSchema(index, schemas.indexSchema);
  if (idxErrors.length > 0) {
    throw new Error(`Invalid index document: ${idxErrors.join('; ')}`);
  }

  const manifests = await mapWithConcurrency(index.components ?? [], concurrency, async (summary) => {
    const target = resolveInSitePrefix(summary.manifestUrl, summary.manifestPath);
    const res = await fetchJsonChecked(target.url, fetchImpl, {
      timeoutMs,
      maxBytes: maxManifestBytes,
      cache,
    });
    if (snapshot) {
      const chk = verifySnapshotTarget(snapshot, target.rel, res.rawText);
      if (!chk.ok) {
        return { summary, manifest: null, snapshotError: chk.reason };
      }
    }
    return { summary, manifest: res.data, snapshotError: null };
  });

  const blueprints = [];
  if (registryDef.includeBlueprints !== false && discovery.endpoints?.blueprints) {
    try {
      const bpIndexTarget = resolveInSitePrefix(discovery.endpoints.blueprints, 'registry/v1/blueprints.json');
      const bpIndexRes = await fetchJsonChecked(bpIndexTarget.url, fetchImpl, {
        timeoutMs,
        maxBytes: maxIndexBytes,
        cache,
      });
      const bpEntries = await mapWithConcurrency(
        bpIndexRes.data.blueprints ?? [],
        concurrency,
        async (bpSummary) => {
          const bpTarget = resolveInSitePrefix(bpSummary.blueprintUrl, bpSummary.blueprintPath);
          const bpRes = await fetchJsonChecked(bpTarget.url, fetchImpl, {
            timeoutMs,
            maxBytes: maxManifestBytes,
            cache,
          });
          if (snapshot) {
            const chk = verifySnapshotTarget(snapshot, bpTarget.rel, bpRes.rawText);
            if (!chk.ok) return null;
          }
          return { summary: bpSummary, blueprint: bpRes.data };
        },
      );
      for (const item of bpEntries) {
        if (item) blueprints.push(item);
      }
    } catch {
      // Optional blueprints failure does not break component federation
    }
  }

  return { discovery, index, manifests, blueprints, snapshot, revocations };
}

/**
 * Loads and aggregates multiple independent KronRegistry-compatible static catalogs
 * with strict JSON Schema validation, TUF-lite snapshot & Ed25519 signature verification,
 * revocations quarantine, OWASP security linting, namespace isolation, bounded concurrency,
 * ETag caching, and fault quarantine for untrusted or malformed remote registries.
 */
export async function loadFederatedCatalog(rootDir, federationConfig, options = {}) {
  const paths = createRegistryPaths(rootDir);
  const [
    federationSchema,
    discoverySchema,
    indexSchema,
    componentSchema,
    blueprintSchema,
    snapshotSchema,
    revocationsSchema,
  ] = await Promise.all([
    readJson(paths.federationSchema),
    readJson(paths.discoverySchema),
    readJson(paths.indexSchema),
    readJson(paths.componentSchema),
    readJson(paths.blueprintSchema),
    readJson(paths.snapshotSchema),
    readJson(paths.revocationsSchema),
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
      blueprintCount: 0,
      blueprints: [],
      quarantined: [],
      diagnostics: configErrors.map((msg) => ({ code: 'INVALID_FEDERATION_CONFIG', message: msg })),
    };
  }

  const enabledRegistries = (federationConfig.registries ?? [])
    .filter((reg) => reg.enabled !== false)
    .sort((a, b) => (a.priority !== b.priority ? a.priority - b.priority : a.id.localeCompare(b.id)));

  const schemas = {
    discoverySchema,
    indexSchema,
    componentSchema,
    blueprintSchema,
    snapshotSchema,
    revocationsSchema,
  };
  const referenceDate = options.referenceDate ?? new Date();
  const mergedById = new Map();
  const mergedBlueprintsById = new Map();
  const registryReports = [];
  const quarantined = [];
  const diagnostics = [];

  for (const reg of enabledRegistries) {
    if (!reg.discoveryUrl && !reg.localPath) {
      const msg = `Registry "${reg.id}" must declare either discoveryUrl or localPath`;
      registryReports.push({
        id: reg.id,
        trustTier: reg.trustTier,
        status: 'quarantined',
        snapshotVerified: false,
        signatureVerified: false,
        accepted: 0,
        rejected: 0,
        error: msg,
      });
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
        snapshotVerified: false,
        signatureVerified: false,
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

    const revokedIds = new Map(
      (loaded.revocations?.revocations ?? []).map((entry) => [entry.componentId, entry]),
    );

    let accepted = 0;
    let rejected = 0;

    for (const { summary, manifest, snapshotError } of loaded.manifests) {
      if (snapshotError) {
        rejected += 1;
        quarantined.push({
          registryId: reg.id,
          componentId: summary?.id ?? 'unknown',
          code: 'SNAPSHOT_MISMATCH',
          reasons: [snapshotError],
        });
        diagnostics.push({
          code: 'SNAPSHOT_MISMATCH',
          registryId: reg.id,
          message: `Quarantined "${summary?.id ?? 'unknown'}" from "${reg.id}": ${snapshotError}`,
        });
        continue;
      }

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

      if (summary?.id && manifest.id !== summary.id) {
        rejected += 1;
        quarantined.push({
          registryId: reg.id,
          componentId: summary.id,
          code: 'SUMMARY_ID_MISMATCH',
          reasons: [`Index summary id "${summary.id}" does not match manifest id "${manifest.id}"`],
        });
        diagnostics.push({
          code: 'SUMMARY_ID_MISMATCH',
          registryId: reg.id,
          message: `Quarantined spoofed entry: summary "${summary.id}" resolved to manifest "${manifest.id}"`,
        });
        continue;
      }

      if (revokedIds.has(manifest.id)) {
        const rev = revokedIds.get(manifest.id);
        rejected += 1;
        quarantined.push({
          registryId: reg.id,
          componentId: manifest.id,
          code: 'COMPONENT_REVOKED',
          reasons: [`Revoked (${rev.severity}) on ${rev.revokedAt}: ${rev.reason}`],
        });
        diagnostics.push({
          code: 'COMPONENT_REVOKED',
          registryId: reg.id,
          message: `Quarantined revoked component "${manifest.id}" from "${reg.id}": ${rev.reason}`,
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

      const secLint = lintManifestSecurity(manifest, `${reg.id}:${manifest.id}`);
      if (!secLint.ok) {
        rejected += 1;
        quarantined.push({
          registryId: reg.id,
          componentId: manifest.id,
          code: 'SECURITY_LINT_FAILED',
          reasons: secLint.errors,
        });
        diagnostics.push({
          code: 'SECURITY_LINT_FAILED',
          registryId: reg.id,
          message: `Quarantined "${manifest.id}" from "${reg.id}": ${secLint.errors[0]}`,
        });
        continue;
      }

      if (reg.checkFreshness !== false) {
        const freshness = validateInterfacesAndFreshness(manifest, `${reg.id}:${manifest.id}`, {
          referenceDate,
        });
        if (freshness.errors.length > 0) {
          rejected += 1;
          quarantined.push({
            registryId: reg.id,
            componentId: manifest.id,
            code: 'STALE_VERIFICATION',
            reasons: freshness.errors,
          });
          diagnostics.push({
            code: 'STALE_VERIFICATION',
            registryId: reg.id,
            message: `Quarantined stale "${manifest.id}" from "${reg.id}": ${freshness.errors[0]}`,
          });
          continue;
        }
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

      const trust = classifyTrustLevel(manifest, {
        ...(options.registryPolicy ? { registryPolicy: options.registryPolicy } : {}),
      });

      accepted += 1;
      mergedById.set(manifest.id, {
        ...summary,
        trustLevel: trust.level,
        manifest,
        provenance: {
          sourceRegistryId: reg.id,
          sourceRegistryName: reg.name,
          trustTier: reg.trustTier,
          priority: reg.priority,
          snapshotVerified: Boolean(loaded.snapshot),
          signatureVerified: Boolean(loaded.snapshot && reg.publicKeyPem),
        },
      });
    }

    for (const { summary, blueprint } of loaded.blueprints ?? []) {
      const bpErrors = validateJsonSchema(blueprint, blueprintSchema);
      if (bpErrors.length > 0) continue;
      if (!namespaceAllowed(blueprint.namespace, reg.allowedNamespaces)) continue;
      if (mergedBlueprintsById.has(blueprint.id)) continue;
      mergedBlueprintsById.set(blueprint.id, {
        ...summary,
        blueprint,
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
      snapshotVerified: Boolean(loaded.snapshot),
      signatureVerified: Boolean(loaded.snapshot && reg.publicKeyPem),
      accepted,
      rejected,
      error: null,
    });
  }

  const components = [...mergedById.values()].sort((a, b) => a.id.localeCompare(b.id));
  const blueprints = [...mergedBlueprintsById.values()].sort((a, b) => a.id.localeCompare(b.id));

  return {
    schemaVersion: '1.0.0',
    ok: registryReports.some((r) => r.status === 'active'),
    federationId: federationConfig.federationId,
    registryReports,
    componentCount: components.length,
    components,
    blueprintCount: blueprints.length,
    blueprints,
    quarantined,
    diagnostics,
  };
}

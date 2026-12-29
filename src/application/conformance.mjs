import path from 'node:path';
import { createRegistryPaths } from '../config/paths.mjs';
import { lintManifestSecurity, scanIndirectPromptInjection } from '../domain/security-linter.mjs';
import { validateSpdxLicenseAllowlist } from '../domain/verification-rules.mjs';
import { fileExists, readJson, readText } from '../io/json-store.mjs';
import { validateJsonSchema } from '../schema/validator.mjs';
import { verifySnapshotSignature, verifySnapshotTarget } from './trust-snapshot.mjs';

function normalizeBaseUrl(rawUrl) {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'https:' && parsed.hostname !== '127.0.0.1' && parsed.hostname !== 'localhost') {
    throw new Error(`Conformance target URL must use https:// (or loopback for local tests), got "${rawUrl}"`);
  }
  const p = parsed.pathname;
  const wk = p.indexOf('/.well-known/');
  if (wk !== -1) {
    return `${parsed.origin}${p.slice(0, wk + 1)}`;
  }
  return parsed.toString().endsWith('/') ? parsed.toString() : `${parsed.toString()}/`;
}

function createTargetReader(target, options = {}) {
  const fetchImpl = options.fetch ?? globalThis.fetch;
  const timeoutMs = options.timeoutMs ?? 10000;

  if (target.rootDir) {
    const root = path.resolve(target.rootDir);
    return {
      mode: 'local',
      location: root,
      async readRaw(relPath) {
        const abs = path.join(root, relPath);
        if (!(await fileExists(abs))) return null;
        return readText(abs);
      },
    };
  }

  const baseUrl = normalizeBaseUrl(target.url);
  return {
    mode: 'remote',
    location: baseUrl,
    async readRaw(relPath) {
      const clean = String(relPath).replace(/^\/+/, '');
      const fullUrl = new URL(clean, baseUrl).toString();
      if (!fullUrl.startsWith(baseUrl)) {
        throw new Error(`Refused out-of-prefix conformance path "${relPath}"`);
      }
      const res = await fetchImpl(fullUrl, {
        method: 'GET',
        headers: { Accept: 'application/json, text/plain' },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`HTTP ${res.status} fetching ${fullUrl}`);
      return res.text();
    },
  };
}

function safeJsonParse(raw) {
  try {
    return { ok: true, value: JSON.parse(raw), error: null };
  } catch (error) {
    return { ok: false, value: null, error: error.message };
  }
}

/**
 * Runs the vendor-neutral KronRegistry Open Registry Specification v1.0 Conformance Suite
 * against any local directory or remote static HTTPS registry.
 */
export async function runConformanceSuite(schemaRootDir, target, options = {}) {
  const paths = createRegistryPaths(schemaRootDir);
  const [
    discoverySchema,
    indexSchema,
    searchIndexSchema,
    capabilitiesSchema,
    categoriesSchema,
    compatibilitySchema,
    taxonomySchema,
    componentSchema,
    blueprintSchema,
    blueprintsSchema,
    graphSchema,
    snapshotSchema,
    revocationsSchema,
  ] = await Promise.all([
    readJson(paths.discoverySchema),
    readJson(paths.indexSchema),
    readJson(paths.searchIndexSchema),
    readJson(paths.capabilitiesSchema),
    readJson(paths.categoriesSchema),
    readJson(paths.compatibilitySchema),
    readJson(paths.taxonomySchema),
    readJson(paths.componentSchema),
    readJson(paths.blueprintSchema),
    readJson(paths.blueprintsSchema),
    readJson(paths.graphSchema),
    readJson(paths.snapshotSchema),
    readJson(paths.revocationsSchema),
  ]);

  const reader = createTargetReader(target, options);
  const checks = [];
  const record = (id, tier, passed, message) => {
    checks.push({ id, tier, passed: Boolean(passed), message });
  };

  async function loadJsonTarget(relPath) {
    try {
      const raw = await reader.readRaw(relPath);
      if (raw === null) return { exists: false, raw: null, data: null, error: 'Missing file (404)' };
      const parsed = safeJsonParse(raw);
      if (!parsed.ok) return { exists: true, raw, data: null, error: `Invalid JSON: ${parsed.error}` };
      return { exists: true, raw, data: parsed.value, error: null };
    } catch (error) {
      return { exists: false, raw: null, data: null, error: error.message };
    }
  }

  // CORE-01: Discovery document
  const discoveryRes = await loadJsonTarget('.well-known/kronregistry.json');
  const discErrors = discoveryRes.data ? validateJsonSchema(discoveryRes.data, discoverySchema) : [discoveryRes.error];
  record(
    'CORE-01',
    'core',
    discErrors.length === 0,
    discErrors.length === 0 ? '.well-known/kronregistry.json conforms to discovery.schema.json' : discErrors[0],
  );

  // CORE-02: Compact catalog index
  const indexRes = await loadJsonTarget('registry/v1/index.json');
  const idxErrors = indexRes.data ? validateJsonSchema(indexRes.data, indexSchema) : [indexRes.error];
  record(
    'CORE-02',
    'core',
    idxErrors.length === 0,
    idxErrors.length === 0
      ? `registry/v1/index.json valid (${indexRes.data.componentCount} component(s))`
      : idxErrors[0],
  );

  // CORE-03: Search index + count parity
  const searchRes = await loadJsonTarget('registry/v1/search-index.json');
  const searchErrors = searchRes.data ? validateJsonSchema(searchRes.data, searchIndexSchema) : [searchRes.error];
  const countParity =
    searchErrors.length === 0 &&
    indexRes.data &&
    searchRes.data.documentCount === indexRes.data.componentCount;
  record(
    'CORE-03',
    'core',
    searchErrors.length === 0 && countParity,
    searchErrors.length === 0 && countParity
      ? 'registry/v1/search-index.json conforms and matches index componentCount'
      : searchErrors[0] ?? 'search-index.json documentCount does not match index.json componentCount',
  );

  // CORE-04: Capabilities & categories indexes
  const [capsRes, catsRes] = await Promise.all([
    loadJsonTarget('registry/v1/capabilities.json'),
    loadJsonTarget('registry/v1/categories.json'),
  ]);
  const capErrors = capsRes.data ? validateJsonSchema(capsRes.data, capabilitiesSchema) : [capsRes.error];
  const catErrors = catsRes.data ? validateJsonSchema(catsRes.data, categoriesSchema) : [catsRes.error];
  record(
    'CORE-04',
    'core',
    capErrors.length === 0 && catErrors.length === 0,
    capErrors.length === 0 && catErrors.length === 0
      ? 'capabilities.json and categories.json conform to v1 schemas'
      : capErrors[0] ?? catErrors[0],
  );

  // CORE-05: Compatibility matrix
  const compatRes = await loadJsonTarget('registry/v1/compatibility.json');
  const compatErrors = compatRes.data ? validateJsonSchema(compatRes.data, compatibilitySchema) : [compatRes.error];
  record(
    'CORE-05',
    'core',
    compatErrors.length === 0,
    compatErrors.length === 0 ? 'registry/v1/compatibility.json conforms to schema' : compatErrors[0],
  );

  // CORE-06: Taxonomy
  const taxRes = await loadJsonTarget('catalog/v1/taxonomy.json');
  const taxErrors = taxRes.data ? validateJsonSchema(taxRes.data, taxonomySchema) : [taxRes.error];
  record(
    'CORE-06',
    'core',
    taxErrors.length === 0,
    taxErrors.length === 0 ? 'catalog/v1/taxonomy.json conforms to schema' : taxErrors[0],
  );

  // CORE-07: llms.txt reachable
  const llmsRaw = await reader.readRaw('llms.txt').catch(() => null);
  record(
    'CORE-07',
    'core',
    typeof llmsRaw === 'string' && llmsRaw.trim().length > 20,
    typeof llmsRaw === 'string' && llmsRaw.trim().length > 20
      ? 'llms.txt published and non-empty'
      : 'llms.txt missing or empty',
  );

  // CORE-08: All manifests listed in index resolve with id parity and valid schema
  const loadedManifests = [];
  const manifestProblems = [];
  for (const summary of indexRes.data?.components ?? []) {
    const mRes = await loadJsonTarget(summary.manifestPath);
    if (!mRes.data) {
      manifestProblems.push(`${summary.manifestPath}: ${mRes.error}`);
      continue;
    }
    const mErrors = validateJsonSchema(mRes.data, componentSchema);
    if (mErrors.length > 0) {
      manifestProblems.push(`${summary.id}: ${mErrors[0]}`);
      continue;
    }
    if (mRes.data.id !== summary.id) {
      manifestProblems.push(`${summary.manifestPath}: id "${mRes.data.id}" != summary "${summary.id}"`);
      continue;
    }
    loadedManifests.push({ summary, manifest: mRes.data, raw: mRes.raw });
  }
  record(
    'CORE-08',
    'core',
    Boolean(indexRes.data) && manifestProblems.length === 0,
    manifestProblems.length === 0
      ? `All ${loadedManifests.length} component manifest(s) conform with ID parity`
      : manifestProblems[0],
  );

  // SEC-01: OSI SPDX license allowlist across all manifests
  const spdxProblems = [];
  for (const { manifest } of loadedManifests) {
    const res = validateSpdxLicenseAllowlist(manifest.governance?.license, manifest.id);
    spdxProblems.push(...res.errors);
  }
  record(
    'SEC-01',
    'security',
    loadedManifests.length > 0 && spdxProblems.length === 0,
    spdxProblems.length === 0 ? 'All manifests use approved OSI SPDX licenses' : spdxProblems[0],
  );

  // SEC-02: Zero prompt-injection, Trojan Source Unicode, or unsafe installCommand violations
  const secProblems = [];
  for (const { manifest } of loadedManifests) {
    const res = lintManifestSecurity(manifest, manifest.id);
    secProblems.push(...res.errors);
  }
  record(
    'SEC-02',
    'security',
    loadedManifests.length > 0 && secProblems.length === 0,
    secProblems.length === 0
      ? 'All manifests pass anti-prompt-injection and OWASP installCommand safety checks'
      : secProblems[0],
  );

  // SEC-03: TUF-lite snapshot.json integrity verification
  const snapRes = await loadJsonTarget('registry/v1/snapshot.json');
  const snapErrors = snapRes.data ? validateJsonSchema(snapRes.data, snapshotSchema) : [snapRes.error];
  let snapHashOk = false;
  let snapReason = snapErrors[0] ?? 'snapshot.json missing';
  if (snapErrors.length === 0 && indexRes.raw) {
    const idxChk = verifySnapshotTarget(snapRes.data, 'registry/v1/index.json', indexRes.raw);
    if (!idxChk.ok) {
      snapReason = idxChk.reason;
    } else {
      let allMatch = true;
      for (const { summary, raw } of loadedManifests) {
        const mChk = verifySnapshotTarget(snapRes.data, summary.manifestPath, raw);
        if (!mChk.ok) {
          allMatch = false;
          snapReason = mChk.reason;
          break;
        }
      }
      if (allMatch) {
        snapHashOk = true;
        snapReason = `snapshot.json verified (${snapRes.data.targetCount} targets, ${snapRes.data.catalogDigest.slice(0, 19)}...)`;
      }
    }
  }
  record('SEC-03', 'security', snapHashOk, snapReason);

  // SEC-04: Optional Ed25519 signature check (if publicKeyPem supplied)
  if (options.publicKeyPem) {
    const sigRes = snapRes.data
      ? verifySnapshotSignature(snapRes.data, options.publicKeyPem)
      : { ok: false, error: 'snapshot.json missing' };
    record(
      'SEC-04',
      'security',
      sigRes.ok,
      sigRes.ok ? `Ed25519 snapshot signature verified (keyId=${sigRes.keyId})` : sigRes.error,
    );
  }

  // SEC-05: Revocations feed
  const revRes = await loadJsonTarget('registry/v1/revocations.json');
  const revErrors = revRes.data ? validateJsonSchema(revRes.data, revocationsSchema) : [revRes.error];
  record(
    'SEC-05',
    'security',
    revErrors.length === 0,
    revErrors.length === 0
      ? `registry/v1/revocations.json valid (${revRes.data.revokedCount} revocation(s))`
      : revErrors[0],
  );

  // COMP-01: Blueprints index & canonical blueprint schemas + prompt safety
  const bpIdxRes = await loadJsonTarget('registry/v1/blueprints.json');
  const bpIdxErrors = bpIdxRes.data ? validateJsonSchema(bpIdxRes.data, blueprintsSchema) : [bpIdxRes.error];
  const bpProblems = [...bpIdxErrors];
  for (const bpSummary of bpIdxRes.data?.blueprints ?? []) {
    const bpRes = await loadJsonTarget(bpSummary.blueprintPath);
    if (!bpRes.data) {
      bpProblems.push(`${bpSummary.blueprintPath}: ${bpRes.error}`);
      continue;
    }
    const errs = validateJsonSchema(bpRes.data, blueprintSchema);
    if (errs.length > 0) bpProblems.push(`${bpSummary.id}: ${errs[0]}`);
    const sec = scanIndirectPromptInjection(bpRes.data, bpSummary.id);
    bpProblems.push(...sec.errors);
  }
  record(
    'COMP-01',
    'composition',
    bpProblems.length === 0,
    bpProblems.length === 0
      ? `Blueprints projection and ${bpIdxRes.data?.blueprintCount ?? 0} blueprint(s) conform`
      : bpProblems[0],
  );

  // COMP-02: Static Knowledge Graph
  const graphRes = await loadJsonTarget('registry/v1/graph.json');
  const graphErrors = graphRes.data ? validateJsonSchema(graphRes.data, graphSchema) : [graphRes.error];
  record(
    'COMP-02',
    'composition',
    graphErrors.length === 0,
    graphErrors.length === 0
      ? `registry/v1/graph.json valid (${graphRes.data.nodeCount} nodes, ${graphRes.data.edgeCount} edges)`
      : graphErrors[0],
  );

  const coreOk = checks.filter((c) => c.tier === 'core').every((c) => c.passed);
  const secOk = coreOk && checks.filter((c) => c.tier === 'security').every((c) => c.passed);
  const compOk = secOk && checks.filter((c) => c.tier === 'composition').every((c) => c.passed);

  let conformanceLevel = 'non-conformant';
  if (compOk) conformanceLevel = 'full';
  else if (secOk) conformanceLevel = 'security';
  else if (coreOk) conformanceLevel = 'core';

  const passedCount = checks.filter((c) => c.passed).length;

  return {
    schemaVersion: '1.0.0',
    specVersion: '1.0.0',
    mode: reader.mode,
    target: reader.location,
    passed: compOk,
    conformanceLevel,
    summary: {
      total: checks.length,
      passed: passedCount,
      failed: checks.length - passedCount,
    },
    checks,
  };
}

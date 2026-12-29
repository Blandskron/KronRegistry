import path from 'node:path';
import { createRegistryPaths } from '../config/paths.mjs';
import { readJson } from '../io/json-store.mjs';
import { loadCanonicalCatalog } from '../application/registry-builder.mjs';

const DEFAULT_REMOTE_TIMEOUT_MS = 10_000;
const DEFAULT_REMOTE_MAX_BYTES = 10 * 1024 * 1024;

function isAllowedBaseUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }
  if (parsed.protocol === 'https:') return true;
  if (
    parsed.protocol === 'http:' &&
    (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost')
  ) {
    return true;
  }
  return false;
}

function normalizeBaseUrl(rawUrl) {
  if (!isAllowedBaseUrl(rawUrl)) {
    throw new Error(
      `Unsupported remote base URL "${rawUrl}": must use https:// (or loopback http://127.0.0.1 for local testing)`,
    );
  }
  return rawUrl.endsWith('/') ? rawUrl : `${rawUrl}/`;
}

async function expandReachableManifestRecords(
  seedIds,
  indexSummaryById,
  fetchManifestBySummary,
  options = {},
) {
  const includeOptional = options.includeOptional === true;
  const loaded = new Map();
  const queue = [...new Set((seedIds ?? []).filter(Boolean))];

  while (queue.length > 0) {
    const id = queue.shift();
    if (loaded.has(id)) continue;
    const summary = indexSummaryById.get(id);
    if (!summary) continue;

    const manifest = await fetchManifestBySummary(summary);
    loaded.set(id, { relativePath: summary.manifestPath, manifest });

    for (const dep of manifest.dependencies?.required ?? []) {
      if (dep.componentId && !loaded.has(dep.componentId)) {
        queue.push(dep.componentId);
      }
    }
    if (includeOptional) {
      for (const dep of manifest.dependencies?.optional ?? []) {
        if (dep.componentId && !loaded.has(dep.componentId)) {
          queue.push(dep.componentId);
        }
      }
    }
  }

  return [...loaded.values()];
}

/**
 * Local read-only data source reading static projections and canonical JSON directly from disk.
 * Uses O(1) index-backed manifest lookups and lazy BFS expansion to avoid O(N) catalog scans.
 */
export function createLocalDataSource(rootDir) {
  const resolvedRoot = path.resolve(rootDir);
  const paths = createRegistryPaths(resolvedRoot);
  let cachedIndex = null;
  let cachedIndexMap = null;
  let cachedBlueprintsIndex = null;
  const manifestCache = new Map();

  async function getIndexAndMap() {
    if (!cachedIndex) {
      cachedIndex = await readJson(paths.indexFile);
      cachedIndexMap = new Map((cachedIndex.components ?? []).map((entry) => [entry.id, entry]));
    }
    return { index: cachedIndex, summaryById: cachedIndexMap };
  }

  async function readManifestBySummary(summary) {
    if (manifestCache.has(summary.id)) {
      return manifestCache.get(summary.id);
    }
    const manifest = await readJson(path.join(resolvedRoot, summary.manifestPath));
    manifestCache.set(summary.id, manifest);
    return manifest;
  }

  return {
    mode: 'local',
    openWorld: false,

    async getSearchIndex() {
      return readJson(paths.searchIndexFile);
    },

    async getDiscoveryDocument() {
      return readJson(paths.wellKnownFile);
    },

    async getIndexDocument() {
      const { index } = await getIndexAndMap();
      return index;
    },

    async getCapabilitiesIndex() {
      return readJson(paths.capabilitiesFile);
    },

    async getTaxonomy() {
      return readJson(paths.taxonomyFile);
    },

    async getBlueprintsIndex() {
      if (!cachedBlueprintsIndex) {
        cachedBlueprintsIndex = await readJson(paths.blueprintsFile);
      }
      return cachedBlueprintsIndex;
    },

    async getKnowledgeGraph() {
      return readJson(paths.graphFile);
    },

    async getAllManifestRecords() {
      const { manifestRecords } = await loadCanonicalCatalog(resolvedRoot);
      return manifestRecords;
    },

    async getAllBlueprintRecords() {
      const { blueprintRecords } = await loadCanonicalCatalog(resolvedRoot);
      return blueprintRecords;
    },

    async getComponentManifest(componentId) {
      const { summaryById } = await getIndexAndMap();
      const summary = summaryById.get(componentId);
      if (!summary) return null;
      return readManifestBySummary(summary);
    },

    async getManifestRecordsForIds(componentIds, options = {}) {
      const { summaryById } = await getIndexAndMap();
      return expandReachableManifestRecords(
        componentIds,
        summaryById,
        readManifestBySummary,
        options,
      );
    },

    async getBlueprintRecord(blueprintId) {
      const bpIndex = await this.getBlueprintsIndex();
      const summary = (bpIndex.blueprints ?? []).find((entry) => entry.id === blueprintId);
      if (!summary) return null;
      const blueprint = await readJson(path.join(resolvedRoot, summary.blueprintPath));
      return { relativePath: summary.blueprintPath, blueprint };
    },
  };
}

/**
 * Remote read-only HTTP data source consuming a static KronRegistry origin
 * (e.g., GitHub Pages) strictly within its declared origin prefix (SSRF-safe,
 * timeout-bounded, size-capped, and lazy BFS for stack/blueprint resolution).
 */
export function createRemoteDataSource(baseUrl, options = {}) {
  const normalizedBase = normalizeBaseUrl(baseUrl);
  const fetchImpl = options.fetch ?? globalThis.fetch;
  const timeoutMs = options.timeoutMs ?? DEFAULT_REMOTE_TIMEOUT_MS;
  const maxBytes = options.maxBytes ?? DEFAULT_REMOTE_MAX_BYTES;
  const cache = new Map();

  async function fetchRelativeJson(relPath) {
    const cleanRel = relPath.replace(/^\/+/, '');
    if (cleanRel.includes('..')) {
      throw new Error(`Rejected unsafe relative path "${relPath}"`);
    }
    const targetUrl = new URL(cleanRel, normalizedBase).toString();
    if (!targetUrl.startsWith(normalizedBase)) {
      throw new Error(`Rejected cross-origin fetch "${targetUrl}" outside "${normalizedBase}"`);
    }

    if (cache.has(targetUrl)) {
      return cache.get(targetUrl);
    }

    const fetchOptions = {
      method: 'GET',
      headers: { Accept: 'application/json' },
    };
    if (Number.isFinite(timeoutMs) && timeoutMs > 0 && typeof AbortSignal?.timeout === 'function') {
      fetchOptions.signal = AbortSignal.timeout(timeoutMs);
    }

    const response = await fetchImpl(targetUrl, fetchOptions);
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} fetching ${targetUrl}`);
    }
    const text = await response.text();
    if (Buffer.byteLength(text, 'utf8') > maxBytes) {
      throw new Error(`Response from ${targetUrl} exceeds maximum allowed size (${maxBytes} bytes)`);
    }
    const parsed = JSON.parse(text);
    cache.set(targetUrl, parsed);
    return parsed;
  }

  async function getIndexSummaryMap() {
    const index = await fetchRelativeJson('registry/v1/index.json');
    return new Map((index.components ?? []).map((entry) => [entry.id, entry]));
  }

  return {
    mode: 'remote',
    openWorld: true,

    async getSearchIndex() {
      return fetchRelativeJson('registry/v1/search-index.json');
    },

    async getDiscoveryDocument() {
      return fetchRelativeJson('.well-known/kronregistry.json');
    },

    async getIndexDocument() {
      return fetchRelativeJson('registry/v1/index.json');
    },

    async getCapabilitiesIndex() {
      return fetchRelativeJson('registry/v1/capabilities.json');
    },

    async getTaxonomy() {
      return fetchRelativeJson('catalog/v1/taxonomy.json');
    },

    async getBlueprintsIndex() {
      return fetchRelativeJson('registry/v1/blueprints.json');
    },

    async getKnowledgeGraph() {
      return fetchRelativeJson('registry/v1/graph.json');
    },

    async getAllManifestRecords() {
      const index = await fetchRelativeJson('registry/v1/index.json');
      const records = [];
      for (const summary of index.components ?? []) {
        const manifest = await fetchRelativeJson(summary.manifestPath);
        records.push({ relativePath: summary.manifestPath, manifest });
      }
      return records;
    },

    async getAllBlueprintRecords() {
      const bpIndex = await fetchRelativeJson('registry/v1/blueprints.json');
      const records = [];
      for (const summary of bpIndex.blueprints ?? []) {
        const blueprint = await fetchRelativeJson(summary.blueprintPath);
        records.push({ relativePath: summary.blueprintPath, blueprint });
      }
      return records;
    },

    async getComponentManifest(componentId) {
      const summaryById = await getIndexSummaryMap();
      const summary = summaryById.get(componentId);
      if (!summary) return null;
      return fetchRelativeJson(summary.manifestPath);
    },

    async getManifestRecordsForIds(componentIds, options = {}) {
      const summaryById = await getIndexSummaryMap();
      return expandReachableManifestRecords(
        componentIds,
        summaryById,
        (summary) => fetchRelativeJson(summary.manifestPath),
        options,
      );
    },

    async getBlueprintRecord(blueprintId) {
      const bpIndex = await fetchRelativeJson('registry/v1/blueprints.json');
      const summary = (bpIndex.blueprints ?? []).find((entry) => entry.id === blueprintId);
      if (!summary) return null;
      const blueprint = await fetchRelativeJson(summary.blueprintPath);
      return { relativePath: summary.blueprintPath, blueprint };
    },
  };
}

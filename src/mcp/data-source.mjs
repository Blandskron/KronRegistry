import { createRegistryPaths } from '../config/paths.mjs';
import { readJson } from '../io/json-store.mjs';
import { loadCanonicalCatalog } from '../application/registry-builder.mjs';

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

/**
 * Local read-only data source reading static projections and canonical JSON directly from disk.
 */
export function createLocalDataSource(rootDir) {
  const paths = createRegistryPaths(rootDir);

  return {
    mode: 'local',
    openWorld: false,

    async getSearchIndex() {
      return readJson(paths.searchIndexFile);
    },

    async getCapabilitiesIndex() {
      return readJson(paths.capabilitiesFile);
    },

    async getTaxonomy() {
      return readJson(paths.taxonomyFile);
    },

    async getBlueprintsIndex() {
      return readJson(paths.blueprintsFile);
    },

    async getAllManifestRecords() {
      const { manifestRecords } = await loadCanonicalCatalog(rootDir);
      return manifestRecords;
    },

    async getAllBlueprintRecords() {
      const { blueprintRecords } = await loadCanonicalCatalog(rootDir);
      return blueprintRecords;
    },

    async getComponentManifest(componentId) {
      const { manifestRecords } = await loadCanonicalCatalog(rootDir);
      const found = manifestRecords.find((record) => record.manifest.id === componentId);
      return found ? found.manifest : null;
    },
  };
}

/**
 * Remote read-only HTTP data source consuming a static KronRegistry origin
 * (e.g., GitHub Pages) strictly within its declared origin prefix (SSRF-safe).
 */
export function createRemoteDataSource(baseUrl, options = {}) {
  const normalizedBase = normalizeBaseUrl(baseUrl);
  const fetchImpl = options.fetch ?? globalThis.fetch;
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

    const response = await fetchImpl(targetUrl, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} fetching ${targetUrl}`);
    }
    const parsed = await response.json();
    cache.set(targetUrl, parsed);
    return parsed;
  }

  return {
    mode: 'remote',
    openWorld: true,

    async getSearchIndex() {
      return fetchRelativeJson('registry/v1/search-index.json');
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
      const index = await fetchRelativeJson('registry/v1/index.json');
      const summary = (index.components ?? []).find((c) => c.id === componentId);
      if (!summary) return null;
      return fetchRelativeJson(summary.manifestPath);
    },
  };
}

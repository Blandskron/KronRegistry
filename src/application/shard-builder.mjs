import fs from 'node:fs/promises';
import path from 'node:path';
import { REGISTRY_METADATA } from '../config/paths.mjs';
import { readJson, writeJson } from '../io/json-store.mjs';
import { computeDocumentEvidenceScore } from './query-engine.mjs';

export const SHARDING_AUTO_THRESHOLD = 500;
const DEFAULT_PAGE_SIZE = 500;

function safeShardFilename(identifier) {
  return String(identifier)
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function buildCompactRow(manifest, relativePath) {
  const capabilities = [...new Set((manifest.capabilities ?? []).map((c) => c.id))].sort();
  const protocols = [
    ...new Set([
      ...(manifest.compatibility?.protocols ?? []),
      ...(manifest.capabilities ?? []).flatMap((c) => c.protocols ?? []),
    ]),
  ].sort();
  const platforms = [...new Set(manifest.requirements?.platforms ?? [])].sort();
  const hasDigest = (manifest.distribution?.packages ?? []).some((p) => Boolean(p.digest));
  const externalAudit = Boolean(manifest.governance?.security?.externalAudit);
  const docLike = {
    lifecycle: manifest.lifecycle,
    installable: Boolean(manifest.distribution?.installable),
    validationStatus: manifest.governance?.validation?.status,
    externalAudit,
    hasDigest,
    hasAdvisories: Boolean(manifest.governance?.security?.advisoriesUrl),
    hasApiContract: (manifest.interfaces?.apiContracts ?? []).length > 0,
    evidenceCount: (manifest.governance?.validation?.evidence ?? []).length,
  };
  const { total: evidenceScore } = computeDocumentEvidenceScore(docLike);

  return {
    id: manifest.id,
    namespace: manifest.namespace,
    displayName: manifest.displayName,
    summary: manifest.summary,
    category: manifest.category,
    lifecycle: manifest.lifecycle,
    installable: Boolean(manifest.distribution?.installable),
    latest: manifest.versioning?.latest ?? null,
    license: manifest.governance?.license ?? null,
    externalAudit,
    hasDigest,
    evidenceScore,
    capabilities,
    protocols,
    platforms,
    manifestPath: relativePath,
  };
}

/**
 * Compiles a Tier 1 Static Sharded catalog (inverted capability shards, category shards,
 * paginated directories, and sparse graph adjacency) enabling O(1) static CDN lookups
 * from 500 to 1,000,000+ components at $0 database cost.
 */
export async function buildStaticShards(manifestRecords, taxonomy, options = {}) {
  const {
    outDir = null,
    write = false,
    pageSize = DEFAULT_PAGE_SIZE,
    metadata = REGISTRY_METADATA,
  } = options;

  const sortedRecords = [...manifestRecords].sort((a, b) => a.manifest.id.localeCompare(b.manifest.id));
  const rows = sortedRecords.map(({ manifest, relativePath }) =>
    buildCompactRow(manifest, relativePath),
  );

  const byCapability = new Map();
  const byCategory = new Map();
  const adjacency = {};

  for (let i = 0; i < sortedRecords.length; i += 1) {
    const { manifest } = sortedRecords[i];
    const row = rows[i];

    if (!byCategory.has(row.category)) byCategory.set(row.category, []);
    byCategory.get(row.category).push(row);

    for (const capId of row.capabilities) {
      if (!byCapability.has(capId)) byCapability.set(capId, []);
      byCapability.get(capId).push(row);
    }

    adjacency[manifest.id] = {
      provides: row.capabilities,
      dependsOn: (manifest.dependencies?.required ?? [])
        .map((d) => d.componentId)
        .filter(Boolean)
        .sort(),
      optionalDeps: (manifest.dependencies?.optional ?? [])
        .map((d) => d.componentId)
        .filter(Boolean)
        .sort(),
      incompatibleWith: (manifest.compatibility?.incompatibleWith ?? [])
        .map((d) => d.componentId ?? d.target)
        .filter(Boolean)
        .sort(),
    };
  }

  const capabilityFiles = {};
  const capabilityShards = new Map();
  for (const capId of [...byCapability.keys()].sort()) {
    const rel = `capabilities/${safeShardFilename(capId)}.json`;
    capabilityFiles[capId] = rel;
    const items = byCapability
      .get(capId)
      .sort((a, b) => b.evidenceScore - a.evidenceScore || a.id.localeCompare(b.id));
    capabilityShards.set(rel, {
      schemaVersion: metadata.schemaVersion,
      capability: capId,
      count: items.length,
      components: items,
    });
  }

  const categoryFiles = {};
  const categoryShards = new Map();
  for (const catId of [...byCategory.keys()].sort()) {
    const rel = `categories/${safeShardFilename(catId)}.json`;
    categoryFiles[catId] = rel;
    const items = byCategory.get(catId);
    categoryShards.set(rel, {
      schemaVersion: metadata.schemaVersion,
      category: catId,
      count: items.length,
      components: items,
    });
  }

  const pages = [];
  const pageShards = new Map();
  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
  for (let p = 0; p < totalPages; p += 1) {
    const rel = `pages/page-${String(p).padStart(3, '0')}.json`;
    const slice = rows.slice(p * pageSize, (p + 1) * pageSize);
    pages.push({ page: p, file: rel, count: slice.length });
    pageShards.set(rel, {
      schemaVersion: metadata.schemaVersion,
      page: p,
      pageSize,
      totalComponents: rows.length,
      components: slice,
    });
  }

  const shardManifest = {
    schemaVersion: metadata.schemaVersion,
    spec: 'kronregistry-static-shards-v1',
    taxonomyVersion: taxonomy?.taxonomyVersion ?? '1.0.0',
    componentCount: rows.length,
    pageSize,
    pageCount: pages.length,
    capabilityShardCount: capabilityShards.size,
    categoryShardCount: categoryShards.size,
    files: {
      adjacency: 'graph/adjacency.json',
      capabilities: capabilityFiles,
      categories: categoryFiles,
      pages,
    },
  };

  if (write && outDir) {
    const targetRoot = path.resolve(outDir);
    await fs.mkdir(targetRoot, { recursive: true });
    const writes = [
      writeJson(path.join(targetRoot, 'manifest.json'), shardManifest),
      writeJson(path.join(targetRoot, 'graph', 'adjacency.json'), {
        schemaVersion: metadata.schemaVersion,
        nodeCount: rows.length,
        adjacency,
      }),
    ];
    for (const [rel, data] of capabilityShards.entries()) {
      writes.push(writeJson(path.join(targetRoot, rel), data));
    }
    for (const [rel, data] of categoryShards.entries()) {
      writes.push(writeJson(path.join(targetRoot, rel), data));
    }
    for (const [rel, data] of pageShards.entries()) {
      writes.push(writeJson(path.join(targetRoot, rel), data));
    }
    await Promise.all(writes);
  }

  return {
    manifest: shardManifest,
    capabilityShards,
    categoryShards,
    pageShards,
    adjacency,
  };
}

/**
 * Queries a Tier 1 sharded directory by reading only the targeted capability/category shard(s)
 * instead of loading the entire catalog.
 */
export async function queryStaticShards(shardsDir, query = {}) {
  const root = path.resolve(shardsDir);
  const shardManifest = await readJson(path.join(root, 'manifest.json'));

  let candidates = [];
  let shardsRead = 0;

  if (query.capability) {
    const rel = shardManifest.files.capabilities[query.capability];
    if (!rel) return { shardsRead: 1, total: 0, results: [] };
    const shard = await readJson(path.join(root, rel));
    shardsRead += 1;
    candidates = shard.components ?? [];
  } else if (query.category) {
    const rel = shardManifest.files.categories[query.category];
    if (!rel) return { shardsRead: 1, total: 0, results: [] };
    const shard = await readJson(path.join(root, rel));
    shardsRead += 1;
    candidates = shard.components ?? [];
  } else {
    const firstPage = shardManifest.files.pages[0];
    if (firstPage) {
      const page = await readJson(path.join(root, firstPage.file));
      shardsRead += 1;
      candidates = page.components ?? [];
    }
  }

  const filtered = candidates.filter((row) => {
    if (query.category && row.category !== query.category) return false;
    if (query.capability && !row.capabilities.includes(query.capability)) return false;
    if (query.lifecycle && row.lifecycle !== query.lifecycle) return false;
    if (query.license && row.license !== query.license) return false;
    if (query.installable === true && !row.installable) return false;
    if (query.hasDigest === true && !row.hasDigest) return false;
    if (query.platform && !row.platforms.includes(query.platform)) return false;
    if (query.protocol && !row.protocols.some((p) => p.toLowerCase() === query.protocol.toLowerCase())) {
      return false;
    }
    return true;
  });

  const limit = Number.isInteger(query.limit) && query.limit > 0 ? query.limit : 50;
  return {
    shardsRead,
    total: filtered.length,
    results: filtered.slice(0, limit),
  };
}

import { createRegistryPaths } from '../config/paths.mjs';
import { readJson } from '../io/json-store.mjs';

const LIFECYCLE_RANK = Object.freeze({
  stable: 6,
  beta: 5,
  alpha: 4,
  experimental: 3,
  'in-development': 2,
  deprecated: 1,
  archived: 0,
});

export function tokenizeText(text) {
  if (!text || typeof text !== 'string') return [];
  const rawTokens = text
    .toLowerCase()
    .split(/[^a-z0-9.+-]+/u)
    .map((part) => part.replace(/^[.+-]+|[.+-]+$/g, ''))
    .filter((part) => part.length >= 2);

  const expanded = new Set();
  for (const token of rawTokens) {
    expanded.add(token);
    if (token.includes('.') || token.includes('-')) {
      for (const piece of token.split(/[.-]+/)) {
        if (piece.length >= 2) expanded.add(piece);
      }
    }
  }
  return [...expanded].sort();
}

function normalizeFilterArray(value) {
  if (value === undefined || value === null) return [];
  const arr = Array.isArray(value) ? value : [value];
  return arr
    .flatMap((entry) => String(entry).split(','))
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);
}

function scoreDocument(doc, queryTerms, rawQueryLower) {
  if (queryTerms.length === 0) return 0;

  const idLower = doc.id.toLowerCase();
  const nameLower = doc.name.toLowerCase();
  const displayLower = doc.displayName.toLowerCase();
  const summaryLower = doc.summary.toLowerCase();
  const categoryLower = doc.category.toLowerCase();
  const tokenSet = new Set(doc.tokens);
  const capLower = doc.capabilities.map((c) => c.toLowerCase());
  const tagLower = doc.tags.map((t) => t.toLowerCase());
  const protoLower = doc.protocols.map((p) => p.toLowerCase());

  let score = 0;

  if (idLower === rawQueryLower || nameLower === rawQueryLower || displayLower === rawQueryLower) {
    score += 100;
  } else if (
    idLower.startsWith(rawQueryLower) ||
    nameLower.startsWith(rawQueryLower) ||
    displayLower.startsWith(rawQueryLower)
  ) {
    score += 50;
  }

  for (const term of queryTerms) {
    let termScore = 0;
    if (idLower === term || nameLower === term || displayLower === term) {
      termScore = Math.max(termScore, 60);
    } else if (idLower.includes(term) || nameLower.includes(term) || displayLower.includes(term)) {
      termScore = Math.max(termScore, 40);
    }
    if (capLower.some((cap) => cap === term || cap.includes(term))) {
      termScore = Math.max(termScore, 35);
    }
    if (tagLower.includes(term) || categoryLower === term) {
      termScore = Math.max(termScore, 30);
    }
    if (protoLower.some((proto) => proto.includes(term))) {
      termScore = Math.max(termScore, 20);
    }
    if (tokenSet.has(term)) {
      termScore = Math.max(termScore, 15);
    } else if (summaryLower.includes(term)) {
      termScore = Math.max(termScore, 10);
    }

    // AND semantics across query terms for precision
    if (termScore === 0) return -1;
    score += termScore;
  }

  return score;
}

/**
 * Queries a prebuilt KronRegistry static search index deterministically.
 */
export function querySearchIndex(searchIndex, query = {}) {
  const categories = normalizeFilterArray(query.category);
  const capabilities = normalizeFilterArray(query.capability);
  const lifecycles = normalizeFilterArray(query.lifecycle);
  const licenses = normalizeFilterArray(query.license);
  const protocols = normalizeFilterArray(query.protocol);
  const runtimes = normalizeFilterArray(query.runtime);
  const distributions = normalizeFilterArray(query.distribution);
  const platforms = normalizeFilterArray(query.platform);
  const validationStatuses = normalizeFilterArray(query.validationStatus);

  const rawQuery = typeof query.q === 'string' ? query.q.trim() : '';
  const rawQueryLower = rawQuery.toLowerCase();
  const queryTerms = rawQuery
    ? rawQueryLower
        .split(/\s+/)
        .map((t) => t.trim())
        .filter(Boolean)
    : [];

  const matched = [];

  for (const doc of searchIndex.documents ?? []) {
    if (categories.length > 0 && !categories.includes(doc.category.toLowerCase())) continue;

    if (capabilities.length > 0) {
      const docCaps = new Set(doc.capabilities.map((c) => c.toLowerCase()));
      if (!capabilities.every((requiredCap) => docCaps.has(requiredCap))) continue;
    }

    if (lifecycles.length > 0 && !lifecycles.includes(doc.lifecycle.toLowerCase())) continue;
    if (licenses.length > 0 && !licenses.includes(doc.license.toLowerCase())) continue;

    if (protocols.length > 0) {
      const docProtos = doc.protocols.map((p) => p.toLowerCase());
      const allProtocolsMatch = protocols.every((wanted) =>
        docProtos.some((existing) => existing === wanted || existing.includes(wanted)),
      );
      if (!allProtocolsMatch) continue;
    }

    if (runtimes.length > 0) {
      const docRuntimes = new Set(doc.runtimes.map((r) => r.toLowerCase()));
      if (!runtimes.every((wanted) => docRuntimes.has(wanted))) continue;
    }

    if (distributions.length > 0) {
      const docDist = new Set(doc.distributionTypes.map((d) => d.toLowerCase()));
      if (!distributions.some((wanted) => docDist.has(wanted))) continue;
    }

    if (platforms.length > 0) {
      const docPlatforms = doc.platforms.map((p) => p.toLowerCase());
      const allPlatformsMatch = platforms.every((wanted) =>
        docPlatforms.some((existing) => existing === wanted || existing.includes(wanted)),
      );
      if (!allPlatformsMatch) continue;
    }

    if (
      validationStatuses.length > 0 &&
      !validationStatuses.includes(doc.validationStatus.toLowerCase())
    ) {
      continue;
    }

    if (typeof query.installable === 'boolean' && doc.installable !== query.installable) continue;
    if (typeof query.standalone === 'boolean' && doc.standalone !== query.standalone) continue;
    if (
      typeof query.ecosystemIndependent === 'boolean' &&
      doc.ecosystemIndependent !== query.ecosystemIndependent
    ) {
      continue;
    }

    const score = scoreDocument(doc, queryTerms, rawQueryLower);
    if (score < 0) continue;

    matched.push({ doc, score });
  }

  matched.sort((left, right) => {
    if (right.score !== left.score) return right.score - left.score;
    if (left.doc.installable !== right.doc.installable) return left.doc.installable ? -1 : 1;
    const leftRank = LIFECYCLE_RANK[left.doc.lifecycle] ?? 0;
    const rightRank = LIFECYCLE_RANK[right.doc.lifecycle] ?? 0;
    if (rightRank !== leftRank) return rightRank - leftRank;
    return left.doc.id.localeCompare(right.doc.id);
  });

  const limit =
    Number.isInteger(query.limit) && query.limit > 0 ? query.limit : matched.length;
  const sliced = matched.slice(0, limit).map(({ doc, score }) => ({
    id: doc.id,
    displayName: doc.displayName,
    summary: doc.summary,
    category: doc.category,
    componentType: doc.componentType,
    lifecycle: doc.lifecycle,
    installable: doc.installable,
    standalone: doc.standalone,
    ecosystemIndependent: doc.ecosystemIndependent,
    latest: doc.latest,
    latestStable: doc.latestStable,
    license: doc.license,
    validationStatus: doc.validationStatus,
    capabilities: doc.capabilities,
    protocols: doc.protocols,
    runtimes: doc.runtimes,
    distributionTypes: doc.distributionTypes,
    manifestPath: doc.manifestPath,
    manifestUrl: doc.manifestUrl,
    ...(rawQuery ? { score } : {}),
  }));

  return {
    schemaVersion: searchIndex.schemaVersion,
    total: matched.length,
    returned: sliced.length,
    query: {
      q: rawQuery || null,
      category: categories,
      capability: capabilities,
      lifecycle: lifecycles,
      license: licenses,
      protocol: protocols,
      runtime: runtimes,
      distribution: distributions,
      platform: platforms,
      validationStatus: validationStatuses,
      installable: typeof query.installable === 'boolean' ? query.installable : null,
      standalone: typeof query.standalone === 'boolean' ? query.standalone : null,
      ecosystemIndependent:
        typeof query.ecosystemIndependent === 'boolean' ? query.ecosystemIndependent : null,
    },
    matches: sliced,
  };
}

export async function searchRegistry(rootDir, query = {}) {
  const paths = createRegistryPaths(rootDir);
  const searchIndex = await readJson(paths.searchIndexFile);
  return querySearchIndex(searchIndex, query);
}

import crypto from 'node:crypto';
import { createRegistryPaths } from '../config/paths.mjs';
import { readJson } from '../io/json-store.mjs';

const LIFECYCLE_WEIGHT = Object.freeze({
  stable: 1.0,
  beta: 0.72,
  alpha: 0.45,
  experimental: 0.3,
  'in-development': 0.05,
  deprecated: 0.02,
  archived: 0.0,
});

const QUERY_STOPWORDS = new Set([
  'a', 'an', 'the', 'for', 'of', 'to', 'in', 'on', 'with', 'and', 'or', 'is', 'that', 'this',
  'system', 'tool', 'platform', 'service', 'server', 'engine', 'solution', 'provider', 'need', 'want',
]);

const LIGHT_MORPHOLOGY_SYNONYMS = Object.freeze({
  manager: ['management', 'store'],
  management: ['manager'],
  database: ['storage', 'store'],
  local: ['self-hosted', 'offline'],
  auth: ['authentication', 'oidc', 'oauth2', 'iam'],
  multiagent: ['multi-agent', 'agent', 'agents', 'mcp', 'a2a'],
});

export function stemToken(token) {
  let t = String(token ?? '').toLowerCase().replace(/[^a-z0-9.+-]/g, '');
  if (t.length > 5 && t.endsWith('ing')) t = t.slice(0, -3);
  else if (t.length > 4 && t.endsWith('ies')) t = `${t.slice(0, -3)}y`;
  else if (t.length > 4 && t.endsWith('ment')) t = t.slice(0, -4);
  else if (t.length > 4 && t.endsWith('s') && !t.endsWith('ss')) t = t.slice(0, -1);
  return t;
}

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

/**
 * Computes a strictly provider-neutral Evidence Score (0..100) derived exclusively
 * from verifiable component metadata. Never inspects namespace, vendor, or tier.
 */
export function computeDocumentEvidenceScore(doc) {
  const installablePts = doc.installable ? 20 : 0;
  const lifecyclePts = Number(((LIFECYCLE_WEIGHT[doc.lifecycle] ?? 0) * 20).toFixed(2));
  const digestPts = doc.hasDigest === true ? 15 : 0;
  const auditPts = doc.externalAudit === true ? 15 : 0;
  const evidencePts = Number(Math.min(10, (doc.evidenceCount ?? 0) * 3.33).toFixed(2));
  const advisoriesPts = doc.hasAdvisories === true ? 5 : 0;
  const apiContractPts = doc.hasApiContract === true ? 5 : 0;
  const verifiedPts = doc.validationStatus === 'verified' ? 5 : 0;
  const platformPts = Number((Math.min(1, (doc.platforms ?? []).length / 4) * 5).toFixed(2));

  const breakdown = {
    installable: installablePts,
    lifecycle: lifecyclePts,
    provenanceDigest: digestPts,
    externalAudit: auditPts,
    evidenceBreadth: evidencePts,
    securityTransparency: advisoriesPts,
    apiContract: apiContractPts,
    verificationStatus: verifiedPts,
    platformBreadth: platformPts,
  };
  const total = Number(Object.values(breakdown).reduce((sum, val) => sum + val, 0).toFixed(2));
  return { total, breakdown };
}

function neutralTieBreakKey(doc) {
  // Hash ONLY the component slug (never namespace/vendor) so renaming a namespace
  // never alters relative tie-break ordering across competing providers.
  const slug = String(doc.name ?? doc.id.split('/').pop() ?? doc.id).toLowerCase();
  return crypto.createHash('sha256').update(slug).digest('hex');
}

function buildDocTermSets(doc) {
  const idExact = new Set(tokenizeText(`${doc.id} ${doc.name} ${doc.displayName}`));
  const capExact = new Set(tokenizeText((doc.capabilities ?? []).join(' ')));
  const tagExact = new Set(tokenizeText([...(doc.tags ?? []), doc.category].join(' ')));
  const protoExact = new Set(tokenizeText([...(doc.protocols ?? []), ...(doc.standards ?? [])].join(' ')));
  const bodyExact = new Set([...(doc.tokens ?? []), ...tokenizeText(doc.summary ?? '')]);

  const stemmedBody = new Set();
  for (const tok of bodyExact) {
    const s = stemToken(tok);
    if (s.length >= 2) stemmedBody.add(s);
  }
  for (const tok of capExact) {
    const s = stemToken(tok);
    if (s.length >= 2) stemmedBody.add(s);
  }

  return { idExact, capExact, tagExact, protoExact, bodyExact, stemmedBody };
}

function computeCorpusDf(docs) {
  const df = new Map();
  let totalLen = 0;
  for (const doc of docs) {
    const unique = new Set(doc.tokens ?? []);
    totalLen += Math.max(1, unique.size);
    for (const tok of unique) {
      df.set(tok, (df.get(tok) ?? 0) + 1);
    }
  }
  return { df, avgDocLen: totalLen / Math.max(1, docs.length), N: docs.length };
}

function scoreDocumentBm25(doc, termSets, corpusStats, activeTerms, rawQueryLower, synonymMap) {
  if (activeTerms.length === 0) {
    return { lexicalScore: 0, matchReasons: [] };
  }

  const idLower = doc.id.toLowerCase();
  const nameLower = doc.name.toLowerCase();
  const displayLower = doc.displayName.toLowerCase();
  const k1 = 1.2;
  const b = 0.75;
  const docLen = Math.max(1, (doc.tokens ?? []).length);

  let lexicalScore = 0;
  let exactPhraseBonus = 0;
  if (idLower === rawQueryLower || nameLower === rawQueryLower || displayLower === rawQueryLower) {
    exactPhraseBonus = 100;
  } else if (
    idLower.startsWith(rawQueryLower) ||
    nameLower.startsWith(rawQueryLower) ||
    displayLower.startsWith(rawQueryLower)
  ) {
    exactPhraseBonus = 40;
  }

  const matchedTerms = [];
  const matchReasons = [];

  for (const origTerm of activeTerms) {
    const stemmed = stemToken(origTerm);
    const taxSynonyms = synonymMap?.[origTerm] ?? synonymMap?.[stemmed] ?? [];
    const morphSynonyms = LIGHT_MORPHOLOGY_SYNONYMS[origTerm] ?? LIGHT_MORPHOLOGY_SYNONYMS[stemmed] ?? [];

    const candidates = [
      { tok: origTerm, weight: 1.0, label: origTerm },
      ...(stemmed !== origTerm ? [{ tok: stemmed, weight: 0.9, label: `${origTerm}~>${stemmed}` }] : []),
      ...morphSynonyms.map((s) => ({ tok: s, weight: 0.65, label: `${origTerm}~>${s}` })),
      ...taxSynonyms.map((s) => ({ tok: s, weight: 0.6, label: `${origTerm}~>${s}` })),
    ];

    let bestTermScore = 0;
    let bestReason = null;

    for (const cand of candidates) {
      const tok = cand.tok;
      let fieldBoost = 0;
      let tf = 0;

      // Exact token-boundary checks only (prevents substring false positives like "rag" matching "storage")
      if (termSets.idExact.has(tok)) {
        fieldBoost = Math.max(fieldBoost, 3.0);
        tf += 2;
      }
      if (termSets.capExact.has(tok)) {
        fieldBoost = Math.max(fieldBoost, 2.4);
        tf += 2;
      }
      if (termSets.tagExact.has(tok)) {
        fieldBoost = Math.max(fieldBoost, 1.8);
        tf += 1;
      }
      if (termSets.protoExact.has(tok)) {
        fieldBoost = Math.max(fieldBoost, 1.5);
        tf += 1;
      }
      if (termSets.bodyExact.has(tok)) {
        fieldBoost = Math.max(fieldBoost, 1.0);
        tf += 1;
      } else if (termSets.stemmedBody.has(tok)) {
        fieldBoost = Math.max(fieldBoost, 0.85);
        tf += 1;
      }

      if (tf === 0) continue;

      const df = corpusStats.df.get(tok) ?? 1;
      const idf = Math.log(1 + (corpusStats.N - df + 0.5) / (df + 0.5));
      const bm25 = idf * ((tf * (k1 + 1)) / (tf + k1 * (1 - b + b * (docLen / corpusStats.avgDocLen))));
      const score = bm25 * fieldBoost * cand.weight * 10;

      if (score > bestTermScore) {
        bestTermScore = score;
        bestReason = cand.label;
      }
    }

    if (bestTermScore > 0) {
      lexicalScore += bestTermScore;
      matchedTerms.push(origTerm);
      matchReasons.push(bestReason);
    }
  }

  const coverage = matchedTerms.length / activeTerms.length;
  // Single-term queries require exact match (coverage=1); multi-term NL queries require >= 50% significant-term coverage
  const minCoverage = activeTerms.length === 1 ? 1.0 : 0.5;
  if (coverage < minCoverage) {
    return { lexicalScore: -1, matchReasons: [] };
  }

  const totalLexical = Number((exactPhraseBonus + lexicalScore * (0.5 + 0.5 * coverage)).toFixed(2));
  return { lexicalScore: totalLexical, matchReasons };
}

/**
 * Queries a prebuilt KronRegistry static search index deterministically using
 * BM25 exact-boundary matching, controlled taxonomy synonyms, multi-facet filtering,
 * and provider-neutral Evidence-Based Ranking with explainability.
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
  const tags = normalizeFilterArray(query.tag);
  const standards = normalizeFilterArray(query.standard);
  const componentTypes = normalizeFilterArray(query.componentType);
  const namespaces = normalizeFilterArray(query.namespace);

  const rawQuery = typeof query.q === 'string' ? query.q.trim() : '';
  const rawQueryLower = rawQuery.toLowerCase();
  const rawTerms = rawQuery
    ? rawQueryLower
        .split(/\s+/)
        .map((t) => t.replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, ''))
        .filter(Boolean)
    : [];
  const significantTerms = rawTerms.filter((t) => !QUERY_STOPWORDS.has(t));
  const activeTerms = significantTerms.length > 0 ? significantTerms : rawTerms;

  const docs = searchIndex.documents ?? [];
  const corpusStats = activeTerms.length > 0 ? computeCorpusDf(docs) : null;
  const synonymMap = searchIndex.synonyms ?? {};

  const matched = [];

  for (const doc of docs) {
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

    if (tags.length > 0) {
      const docTags = new Set((doc.tags ?? []).map((t) => t.toLowerCase()));
      if (!tags.every((wanted) => docTags.has(wanted))) continue;
    }

    if (standards.length > 0) {
      const docStandards = (doc.standards ?? []).map((s) => s.toLowerCase());
      if (!standards.every((wanted) => docStandards.some((s) => s.includes(wanted)))) continue;
    }

    if (componentTypes.length > 0 && !componentTypes.includes(doc.componentType.toLowerCase())) {
      continue;
    }

    if (namespaces.length > 0 && !namespaces.includes(doc.namespace.toLowerCase())) {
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
    if (typeof query.externalAudit === 'boolean' && Boolean(doc.externalAudit) !== query.externalAudit) {
      continue;
    }
    if (typeof query.hasDigest === 'boolean' && Boolean(doc.hasDigest) !== query.hasDigest) {
      continue;
    }

    let lexicalScore = 0;
    let matchReasons = [];
    if (activeTerms.length > 0) {
      const termSets = buildDocTermSets(doc);
      const scored = scoreDocumentBm25(
        doc,
        termSets,
        corpusStats,
        activeTerms,
        rawQueryLower,
        synonymMap,
      );
      if (scored.lexicalScore < 0) continue;
      lexicalScore = scored.lexicalScore;
      matchReasons = scored.matchReasons;
    }

    const evidence = computeDocumentEvidenceScore(doc);
    const combinedScore = Number((lexicalScore + evidence.total * 0.5).toFixed(2));
    matched.push({
      doc,
      lexicalScore,
      combinedScore,
      evidenceScore: evidence.total,
      evidenceBreakdown: evidence.breakdown,
      matchReasons,
      tieKey: neutralTieBreakKey(doc),
    });
  }

  // Strictly provider-neutral deterministic sort:
  // combinedScore desc -> evidenceScore desc -> installable -> neutral slug hash (zero alphabetical vendor bias!)
  matched.sort((left, right) => {
    if (right.combinedScore !== left.combinedScore) return right.combinedScore - left.combinedScore;
    if (right.evidenceScore !== left.evidenceScore) return right.evidenceScore - left.evidenceScore;
    if (left.doc.installable !== right.doc.installable) return left.doc.installable ? -1 : 1;
    if (left.tieKey !== right.tieKey) return left.tieKey.localeCompare(right.tieKey);
    return left.doc.id.localeCompare(right.doc.id);
  });

  const limit =
    Number.isInteger(query.limit) && query.limit > 0 ? query.limit : matched.length;
  const sliced = matched.slice(0, limit).map((item) => {
    const { doc } = item;
    return {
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
      evidenceScore: item.evidenceScore,
      evidenceBreakdown: item.evidenceBreakdown,
      ...(rawQuery ? { score: item.combinedScore, matchReasons: item.matchReasons } : {}),
    };
  });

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
      tag: tags,
      standard: standards,
      componentType: componentTypes,
      namespace: namespaces,
      installable: typeof query.installable === 'boolean' ? query.installable : null,
      standalone: typeof query.standalone === 'boolean' ? query.standalone : null,
      ecosystemIndependent:
        typeof query.ecosystemIndependent === 'boolean' ? query.ecosystemIndependent : null,
      externalAudit: typeof query.externalAudit === 'boolean' ? query.externalAudit : null,
      hasDigest: typeof query.hasDigest === 'boolean' ? query.hasDigest : null,
    },
    matches: sliced,
  };
}

export async function searchRegistry(rootDir, query = {}) {
  const paths = createRegistryPaths(rootDir);
  const searchIndex = await readJson(paths.searchIndexFile);
  return querySearchIndex(searchIndex, query);
}

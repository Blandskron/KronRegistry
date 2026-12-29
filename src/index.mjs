import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createKronRegistryHttpServer } from './api/http-server.mjs';
import { evaluateBlueprint, resolveRegistryBlueprint } from './application/blueprint-resolver.mjs';
import {
  resolveByCapabilities,
  resolveRegistryCapabilities,
} from './application/capability-solver.mjs';
import { projectComponentView } from './application/component-view.mjs';
import { runConformanceSuite } from './application/conformance.mjs';
import { loadFederatedCatalog } from './application/federation.mjs';
import { auditCatalogFreshness } from './application/freshness-auditor.mjs';
import { generateKnowledgeGraphProjection } from './application/knowledge-graph.mjs';
import { generateLockfile } from './application/lockfile.mjs';
import { mirrorFederatedCatalog } from './application/mirror.mjs';
import { auditCatalogOsv, formatOsvAuditMarkdown } from './application/osv-auditor.mjs';
import {
  computeDocumentEvidenceScore,
  querySearchIndex,
  searchRegistry,
  stemToken,
  tokenizeText,
} from './application/query-engine.mjs';
import { buildRegistryProjections, loadCanonicalCatalog } from './application/registry-builder.mjs';
import { validateRegistry } from './application/registry-validator.mjs';
import { checkUpstreamReleases } from './application/release-monitor.mjs';
import { parseComponentRequest, resolveComponentStack, resolveRegistryStack } from './application/resolver.mjs';
import { scaffoldManifestFromGitHub } from './application/scaffolder.mjs';
import {
  SHARDING_AUTO_THRESHOLD,
  buildStaticShards,
  queryStaticShards,
} from './application/shard-builder.mjs';
import {
  generateRevocationsProjection,
  generateSnapshotProjection,
  signSnapshot,
  verifySnapshotSignature,
  verifySnapshotTarget,
} from './application/trust-snapshot.mjs';
import { createRegistryPaths, DEFAULT_REGISTRY_POLICY, REGISTRY_METADATA } from './config/paths.mjs';
import { buildPackageUrl } from './domain/purl.mjs';
import {
  classifyTrustLevel,
  damerauLevenshtein,
  lintManifestSecurity,
  scanIndirectPromptInjection,
  validateInstallCommandSafety,
  validateTyposquatting,
} from './domain/security-linter.mjs';
import { readJson } from './io/json-store.mjs';
import { createLocalDataSource, createRemoteDataSource } from './mcp/data-source.mjs';
import { attachStdioTransport, createMcpServer } from './mcp/server.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** Absolute root directory of the installed @blandskron/kronregistry package and bundled catalog. */
export const PACKAGE_ROOT = path.resolve(__dirname, '..');

/**
 * Queries the bundled (or custom rootDir) static search index with multi-facet filters.
 */
export async function searchCatalog(query = {}, options = {}) {
  const rootDir = options.rootDir ?? PACKAGE_ROOT;
  return searchRegistry(rootDir, query);
}

/**
 * Returns the compact catalog index (registry/v1/index.json).
 */
export async function listComponents(options = {}) {
  const paths = createRegistryPaths(options.rootDir ?? PACKAGE_ROOT);
  return readJson(paths.indexFile);
}

/**
 * Returns the full canonical component manifest by reverse-DNS ID (e.g. "cl.blandskron/kroniam").
 */
export async function getComponent(componentId, options = {}) {
  if (typeof componentId !== 'string' || !componentId.includes('/')) {
    throw new Error(`Invalid component ID "${String(componentId)}": expected "<namespace>/<name>"`);
  }
  const index = await listComponents(options);
  const entry = (index.components ?? []).find((item) => item.id === componentId);
  if (!entry) return null;
  const rootDir = path.resolve(options.rootDir ?? PACKAGE_ROOT);
  const manifest = await readJson(path.join(rootDir, entry.manifestPath));
  return projectComponentView(manifest, options.view ?? 'full');
}

/**
 * Returns the inverted capabilities index (registry/v1/capabilities.json).
 */
export async function listCapabilities(options = {}) {
  const paths = createRegistryPaths(options.rootDir ?? PACKAGE_ROOT);
  return readJson(paths.capabilitiesFile);
}

/**
 * Returns the reusable application blueprints index (registry/v1/blueprints.json).
 */
export async function listBlueprints(options = {}) {
  const paths = createRegistryPaths(options.rootDir ?? PACKAGE_ROOT);
  return readJson(paths.blueprintsFile);
}

/**
 * Resolves transitive dependencies, version constraints, platforms, and conflicts for component requests.
 */
export async function resolveStack(componentRequests, options = {}) {
  const { rootDir = PACKAGE_ROOT, ...resolverOptions } = options;
  return resolveRegistryStack(rootDir, componentRequests, resolverOptions);
}

/**
 * Evaluates a capability-slot blueprint with optional third-party slot overrides.
 */
export async function resolveBlueprint(blueprintId, options = {}) {
  const { rootDir = PACKAGE_ROOT, ...blueprintOptions } = options;
  return resolveRegistryBlueprint(rootDir, blueprintId, blueprintOptions);
}

/**
 * Returns the static typed Knowledge Graph projection (registry/v1/graph.json).
 */
export async function getKnowledgeGraph(options = {}) {
  const paths = createRegistryPaths(options.rootDir ?? PACKAGE_ROOT);
  return readJson(paths.graphFile);
}

/**
 * Synthesizes a provider-neutral stack and lockfile directly from functional capability requirements.
 */
export async function resolveCapabilities(requiredCapabilities, options = {}) {
  const { rootDir = PACKAGE_ROOT, ...solverOptions } = options;
  return resolveRegistryCapabilities(rootDir, requiredCapabilities, solverOptions);
}

export {
  DEFAULT_REGISTRY_POLICY,
  REGISTRY_METADATA,
  SHARDING_AUTO_THRESHOLD,
  attachStdioTransport,
  auditCatalogFreshness,
  auditCatalogOsv,
  buildPackageUrl,
  buildRegistryProjections,
  buildStaticShards,
  checkUpstreamReleases,
  classifyTrustLevel,
  computeDocumentEvidenceScore,
  createKronRegistryHttpServer,
  createLocalDataSource,
  createMcpServer,
  createRegistryPaths,
  createRemoteDataSource,
  damerauLevenshtein,
  evaluateBlueprint,
  formatOsvAuditMarkdown,
  generateKnowledgeGraphProjection,
  generateLockfile,
  generateRevocationsProjection,
  generateSnapshotProjection,
  lintManifestSecurity,
  loadCanonicalCatalog,
  loadFederatedCatalog,
  mirrorFederatedCatalog,
  parseComponentRequest,
  projectComponentView,
  querySearchIndex,
  queryStaticShards,
  resolveByCapabilities,
  resolveComponentStack,
  resolveRegistryBlueprint,
  resolveRegistryCapabilities,
  resolveRegistryStack,
  runConformanceSuite,
  scaffoldManifestFromGitHub,
  scanIndirectPromptInjection,
  searchRegistry,
  signSnapshot,
  stemToken,
  tokenizeText,
  validateInstallCommandSafety,
  validateRegistry,
  validateTyposquatting,
  verifySnapshotSignature,
  verifySnapshotTarget,
};

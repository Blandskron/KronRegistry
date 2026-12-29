import { REGISTRY_METADATA, createRegistryPaths } from '../config/paths.mjs';
import { readJson } from '../io/json-store.mjs';
import { generateLockfile } from './lockfile.mjs';
import { querySearchIndex } from './query-engine.mjs';
import { loadCanonicalCatalog } from './registry-builder.mjs';
import { resolveComponentStack } from './resolver.mjs';

/**
 * Synthesizes a verified, provider-neutral component stack directly from functional
 * capability requirements and technical constraints (license, platform, digest, audit, etc.),
 * returning ranked alternatives, transitive resolution, and a deterministic lockfile.
 */
export function resolveByCapabilities(manifestRecords, searchIndex, requiredCapabilities, options = {}) {
  const caps = [...new Set((requiredCapabilities ?? []).map((c) => String(c).trim()).filter(Boolean))];
  const installable = options.installable !== false;
  const strictInstallable = options.strictInstallable !== false;
  const constraints = {
    installable,
    ...(options.license ? { license: options.license } : {}),
    ...(options.platform ? { platform: options.platform } : {}),
    ...(options.protocol ? { protocol: options.protocol } : {}),
    ...(options.runtime ? { runtime: options.runtime } : {}),
    ...(options.distribution ? { distribution: options.distribution } : {}),
    ...(typeof options.standalone === 'boolean' ? { standalone: options.standalone } : {}),
    ...(typeof options.ecosystemIndependent === 'boolean'
      ? { ecosystemIndependent: options.ecosystemIndependent }
      : {}),
    ...(typeof options.externalAudit === 'boolean' ? { externalAudit: options.externalAudit } : {}),
    ...(typeof options.hasDigest === 'boolean' ? { hasDigest: options.hasDigest } : {}),
  };

  const manifestById = new Map(manifestRecords.map((r) => [r.manifest.id, r.manifest]));
  const conflicts = [];
  const slotPlan = [];
  const selectedIds = [];

  for (const capId of caps) {
    let candidates = querySearchIndex(searchIndex, {
      ...constraints,
      capability: capId,
    }).matches;

    if (Number.isInteger(options.maxMemoryMb) && options.maxMemoryMb > 0) {
      candidates = candidates.filter((m) => {
        const mem = manifestById.get(m.id)?.requirements?.resources?.recommendedMemoryMb;
        return mem === null || mem === undefined || mem <= options.maxMemoryMb;
      });
    }

    if (candidates.length === 0) {
      conflicts.push({
        code: 'UNSATISFIED_CAPABILITY',
        message: `No registered component satisfies capability "${capId}" under the requested constraints.`,
        components: [],
      });
      slotPlan.push({
        capability: capId,
        satisfied: false,
        selected: null,
        alternatives: [],
      });
      continue;
    }

    const best = candidates[0];
    selectedIds.push(best.id);
    slotPlan.push({
      capability: capId,
      satisfied: true,
      selected: {
        id: best.id,
        displayName: best.displayName,
        lifecycle: best.lifecycle,
        latest: best.latest,
        license: best.license,
        evidenceScore: best.evidenceScore,
      },
      alternatives: candidates.slice(1, 5).map((alt) => ({
        id: alt.id,
        displayName: alt.displayName,
        lifecycle: alt.lifecycle,
        latest: alt.latest,
        license: alt.license,
        evidenceScore: alt.evidenceScore,
      })),
    });
  }

  const uniqueSelected = [...new Set(selectedIds)];
  const resolution = resolveComponentStack(manifestRecords, uniqueSelected, {
    includeOptional: options.includeOptional === true,
    strictInstallable,
  });

  conflicts.push(...resolution.conflicts);

  const lockfile =
    options.includeLockfile !== false
      ? generateLockfile(resolution, manifestRecords, { kind: 'capabilities' })
      : null;

  return {
    schemaVersion: REGISTRY_METADATA.schemaVersion,
    ok: conflicts.length === 0,
    requiredCapabilities: caps,
    constraints,
    slotPlan,
    resolution,
    ...(lockfile ? { lockfile } : {}),
    conflicts,
    warnings: resolution.warnings,
  };
}

export async function resolveRegistryCapabilities(rootDir, requiredCapabilities, options = {}) {
  const paths = createRegistryPaths(rootDir);
  const [{ manifestRecords }, searchIndex] = await Promise.all([
    loadCanonicalCatalog(rootDir),
    readJson(paths.searchIndexFile),
  ]);
  return resolveByCapabilities(manifestRecords, searchIndex, requiredCapabilities, options);
}

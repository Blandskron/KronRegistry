import { REGISTRY_METADATA } from '../config/paths.mjs';
import { compareSemver } from '../domain/semver.mjs';
import { isValidSemverRange, maxSatisfying, satisfiesRange } from '../domain/semver-range.mjs';
import { loadCanonicalCatalog } from './registry-builder.mjs';

const CONTAINER_PLATFORM_REGEX = /^[a-z0-9-]+\/[a-z0-9-]+$/;

/**
 * Parses a component request like "cl.blandskron/kroniam" or "cl.blandskron/kroniam@>=1.0.0,<2.0.0".
 */
export function parseComponentRequest(spec) {
  if (typeof spec !== 'string' || spec.trim().length === 0) {
    throw new Error('Component request must be a non-empty string');
  }
  const trimmed = spec.trim();
  const atIndex = trimmed.indexOf('@');
  if (atIndex === -1) {
    return { id: trimmed, constraint: null };
  }
  const id = trimmed.slice(0, atIndex).trim();
  const constraint = trimmed.slice(atIndex + 1).trim();
  return { id, constraint: constraint.length > 0 ? constraint : null };
}

function resolvePrimaryPackageInstall(manifest, resolvedVersion) {
  const packages = manifest.distribution.packages ?? [];
  const exactVersionMatch = resolvedVersion
    ? packages.find(
        (pkg) =>
          pkg.registryType === manifest.distribution.primary &&
          pkg.role === 'primary' &&
          pkg.version === resolvedVersion,
      ) ??
      packages.find(
        (pkg) => pkg.registryType === manifest.distribution.primary && pkg.version === resolvedVersion,
      )
    : null;

  if (exactVersionMatch) {
    return {
      installCommand: exactVersionMatch.installCommand ?? null,
      digest: exactVersionMatch.digest ?? null,
      synthesized: false,
    };
  }

  const primaryMatch = packages.find(
    (pkg) => pkg.registryType === manifest.distribution.primary && pkg.role === 'primary',
  );
  const fallbackMatch = packages.find((pkg) => pkg.registryType === manifest.distribution.primary);
  const selected = primaryMatch ?? fallbackMatch ?? packages[0];
  if (!selected) {
    return { installCommand: null, digest: null, synthesized: false };
  }

  const baseCommand = selected.installCommand ?? null;
  if (
    resolvedVersion &&
    selected.version &&
    selected.version !== 'unreleased' &&
    selected.version !== resolvedVersion
  ) {
    const rewritten =
      baseCommand && baseCommand.includes(selected.version)
        ? baseCommand.replaceAll(selected.version, resolvedVersion)
        : baseCommand;
    return {
      installCommand: rewritten,
      digest: null,
      synthesized: true,
      declaredVersion: selected.version,
    };
  }

  return {
    installCommand: baseCommand,
    digest: selected.digest ?? null,
    synthesized: false,
  };
}

function detectCycleAndSort(activeIds, edgesById) {
  const sortedIds = [...activeIds].sort();
  const color = new Map(); // 0=unvisited, 1=visiting, 2=visited
  const cycles = [];

  function dfs(node, trail) {
    color.set(node, 1);
    for (const depId of [...(edgesById.get(node) ?? [])].sort()) {
      if (!activeIds.has(depId)) continue;
      const state = color.get(depId) ?? 0;
      if (state === 1) {
        const start = trail.indexOf(depId);
        cycles.push([...trail.slice(start), depId]);
      } else if (state === 0) {
        dfs(depId, [...trail, depId]);
      }
    }
    color.set(node, 2);
  }

  for (const id of sortedIds) {
    if ((color.get(id) ?? 0) === 0) {
      dfs(id, [id]);
    }
  }

  // Kahn's topological sort where dependencies appear BEFORE dependents
  const inDegree = new Map();
  const dependents = new Map();
  for (const id of sortedIds) {
    inDegree.set(id, 0);
    dependents.set(id, []);
  }

  for (const id of sortedIds) {
    const deps = [...new Set([...(edgesById.get(id) ?? [])].filter((d) => activeIds.has(d)))];
    inDegree.set(id, deps.length);
    for (const depId of deps) {
      dependents.get(depId).push(id);
    }
  }

  const ready = sortedIds.filter((id) => inDegree.get(id) === 0).sort();
  const order = [];

  while (ready.length > 0) {
    const current = ready.shift();
    order.push(current);
    for (const dependentId of dependents.get(current).sort()) {
      const nextDeg = inDegree.get(dependentId) - 1;
      inDegree.set(dependentId, nextDeg);
      if (nextDeg === 0) {
        ready.push(dependentId);
        ready.sort();
      }
    }
  }

  // Append any nodes trapped in a cycle deterministically so diagnostics remain complete
  for (const id of sortedIds) {
    if (!order.includes(id)) {
      order.push(id);
    }
  }

  return { order, cycles };
}

/**
 * Resolves transitive dependencies, version constraints, incompatibilities,
 * runtime requirements, shared services, and container platform intersections.
 */
export function resolveComponentStack(manifestRecords, requestSpecs, options = {}) {
  const includeOptional = options.includeOptional === true;
  const strictInstallable = options.strictInstallable === true;

  const byId = new Map(manifestRecords.map((record) => [record.manifest.id, record]));
  const conflicts = [];
  const warnings = [];

  const requested = (requestSpecs ?? []).map((spec) =>
    typeof spec === 'string' ? parseComponentRequest(spec) : { id: spec.id, constraint: spec.constraint ?? null },
  );

  if (requested.length === 0) {
    warnings.push({
      code: 'EMPTY_REQUEST',
      message: 'No components were requested for resolution.',
      components: [],
    });
  }

  // Active component state tracked during BFS expansion
  const stateById = new Map();
  const dependencyEdges = new Map();
  const queue = [];

  function ensureNode(id, reason, parentId, constraint) {
    if (!byId.has(id)) {
      conflicts.push({
        code: 'UNKNOWN_COMPONENT',
        message: parentId
          ? `Component "${parentId}" depends on unknown component "${id}".`
          : `Requested component "${id}" does not exist in catalog.`,
        components: parentId ? [parentId, id] : [id],
      });
      return;
    }

    if (constraint !== null && !isValidSemverRange(constraint)) {
      conflicts.push({
        code: 'INVALID_VERSION_RANGE',
        message: `Invalid SemVer constraint "${constraint}" for component "${id}".`,
        components: parentId ? [parentId, id] : [id],
      });
    }

    let node = stateById.get(id);
    if (!node) {
      node = {
        id,
        reason,
        requiredBy: new Set(),
        constraints: [],
      };
      stateById.set(id, node);
      dependencyEdges.set(id, new Set());
      queue.push(id);
    } else if (reason === 'requested') {
      node.reason = 'requested';
    } else if (reason === 'required-dependency' && node.reason === 'optional-dependency') {
      node.reason = 'required-dependency';
    }

    if (parentId) {
      node.requiredBy.add(parentId);
    }
    if (constraint !== null && isValidSemverRange(constraint)) {
      node.constraints.push({ from: parentId ?? 'request', range: constraint });
    }
  }

  for (const req of requested) {
    ensureNode(req.id, 'requested', null, req.constraint);
  }

  while (queue.length > 0) {
    const currentId = queue.shift();
    const { manifest } = byId.get(currentId);

    for (const dep of manifest.dependencies.required ?? []) {
      if (!dep.componentId) continue;
      dependencyEdges.get(currentId).add(dep.componentId);
      ensureNode(dep.componentId, 'required-dependency', currentId, dep.versionRange);
    }

    if (includeOptional) {
      for (const dep of manifest.dependencies.optional ?? []) {
        if (!dep.componentId) continue;
        dependencyEdges.get(currentId).add(dep.componentId);
        ensureNode(dep.componentId, 'optional-dependency', currentId, dep.versionRange);
      }
    }
  }

  const activeIds = new Set(stateById.keys());
  const { order, cycles } = detectCycleAndSort(activeIds, dependencyEdges);

  for (const cycle of cycles) {
    conflicts.push({
      code: 'DEPENDENCY_CYCLE',
      message: `Circular dependency detected: ${cycle.join(' -> ')}.`,
      components: [...new Set(cycle)].sort(),
    });
  }

const MAX_BACKTRACK_STEPS = 200;

/**
 * Bounded PubGrub-lite backtracking solver for components whose `versioning.versions[]`
 * entries declare version-scoped `dependencies` (e.g., v2 requires dep>=2, v1 requires dep^1).
 * Returns a Map<id, version> if a mutually compatible assignment exists within the step budget,
 * or null to fall back to standard per-node conflict diagnostics.
 */
function solveVersionScopedBacktracking(order, byId, stateById) {
  const hasVersionScopedDeps = order.some((id) =>
    (byId.get(id)?.manifest?.versioning?.versions ?? []).some(
      (v) => Array.isArray(v.dependencies) && v.dependencies.length > 0,
    ),
  );
  if (!hasVersionScopedDeps) return null;

  const candidateVersions = new Map();
  for (const id of order) {
    const manifest = byId.get(id).manifest;
    const node = stateById.get(id);
    const baseRanges = node.constraints.map((c) => c.range);
    const entries = (manifest.versioning.versions ?? [])
      .filter((entry) => entry.yanked !== true)
      .sort((a, b) => compareSemver(b.version, a.version));
    const filtered = entries.filter((entry) =>
      baseRanges.every((range) => satisfiesRange(entry.version, range, { includePrerelease: true })),
    );
    candidateVersions.set(id, filtered);
  }

  let steps = 0;
  const assignment = new Map();
  const extraConstraints = new Map(); // id -> Array<{ from, range }>

  function isConsistentWith(id, version) {
    const extras = extraConstraints.get(id) ?? [];
    return extras.every((c) => satisfiesRange(version, c.range, { includePrerelease: true }));
  }

  function backtrack(index) {
    steps += 1;
    if (steps > MAX_BACKTRACK_STEPS) return false;
    if (index >= order.length) return true;

    const id = order[index];
    const candidates = candidateVersions.get(id) ?? [];
    if (candidates.length === 0) {
      if ((byId.get(id).manifest.versioning.versions ?? []).length === 0) {
        assignment.set(id, null);
        return backtrack(index + 1);
      }
      return false;
    }

    for (const entry of candidates) {
      if (!isConsistentWith(id, entry.version)) continue;

      const added = [];
      let depsOk = true;
      for (const vDep of entry.dependencies ?? []) {
        if (!vDep.componentId || !isValidSemverRange(vDep.versionRange)) continue;
        if (assignment.has(vDep.componentId)) {
          const picked = assignment.get(vDep.componentId);
          if (!picked || !satisfiesRange(picked, vDep.versionRange, { includePrerelease: true })) {
            depsOk = false;
            break;
          }
        }
        if (!extraConstraints.has(vDep.componentId)) extraConstraints.set(vDep.componentId, []);
        const rec = { from: `${id}@${entry.version}`, range: vDep.versionRange };
        extraConstraints.get(vDep.componentId).push(rec);
        added.push([vDep.componentId, rec]);
      }

      if (depsOk) {
        assignment.set(id, entry.version);
        if (backtrack(index + 1)) return true;
        assignment.delete(id);
      }

      for (const [depId, rec] of added) {
        const list = extraConstraints.get(depId);
        const pos = list.indexOf(rec);
        if (pos !== -1) list.splice(pos, 1);
      }
    }

    return false;
  }

  return backtrack(0) ? assignment : null;
}

  // Resolve versions and check lifecycle/installability
  const backtracked = solveVersionScopedBacktracking(order, byId, stateById);
  const installOrder = [];
  for (const id of order) {
    const { manifest, relativePath } = byId.get(id);
    const node = stateById.get(id);
    const activeVersions = (manifest.versioning.versions ?? [])
      .filter((entry) => entry.yanked !== true)
      .map((entry) => entry.version);
    const constraintRanges = node.constraints.map((c) => c.range);

    let resolvedVersion = backtracked?.has(id) ? backtracked.get(id) : null;
    if (backtracked?.has(id)) {
      // Backtracking solver already selected a mutually compatible version
    } else if (activeVersions.length === 0) {
      if (constraintRanges.length > 0) {
        conflicts.push({
          code: 'VERSION_CONFLICT',
          message: `Component "${id}" has no published versions to satisfy constraint(s): ${constraintRanges.join(', ')}.`,
          components: [id, ...[...node.requiredBy].sort()],
        });
      }
    } else if (constraintRanges.length === 0) {
      resolvedVersion = manifest.versioning.latestStable ?? manifest.versioning.latest ?? activeVersions[0];
    } else {
      const hasStableVersions = (manifest.versioning.versions ?? []).some(
        (v) => v.channel === 'stable' && v.yanked !== true,
      );
      resolvedVersion = maxSatisfying(activeVersions, constraintRanges, {
        preferStable: true,
        includePrerelease: !hasStableVersions,
      });

      if (resolvedVersion === null) {
        const detail = node.constraints.map((c) => `${c.range} (from ${c.from})`).join('; ');
        conflicts.push({
          code: 'VERSION_CONFLICT',
          message: `No available version of "${id}" (${activeVersions.join(', ')}) satisfies all constraints: ${detail}.`,
          components: [id, ...[...node.requiredBy].sort()],
        });
      }
    }

    if (!manifest.distribution.installable) {
      const target = strictInstallable ? conflicts : warnings;
      target.push({
        code: 'NOT_INSTALLABLE',
        message: `Component "${id}" (${manifest.lifecycle}) is not currently installable.`,
        components: [id],
      });
    } else if (['alpha', 'beta', 'experimental'].includes(manifest.lifecycle)) {
      warnings.push({
        code: 'PRERELEASE_COMPONENT',
        message: `Component "${id}" is in "${manifest.lifecycle}" lifecycle (${resolvedVersion ?? 'unreleased'}); pin exact versions and review breaking-change policy.`,
        components: [id],
      });
    }

    if (manifest.governance.security.externalAudit === false) {
      warnings.push({
        code: 'UNVERIFIED_SECURITY_AUDIT',
        message: `Component "${id}" has no independent external security audit recorded.`,
        components: [id],
      });
    }

    const primaryInstall = resolvePrimaryPackageInstall(manifest, resolvedVersion);
    if (primaryInstall.synthesized) {
      warnings.push({
        code: 'VERSION_COMMAND_SYNTHESIZED',
        message: `Install command for "${id}@${resolvedVersion}" was rewritten from latest package version "${primaryInstall.declaredVersion}"; digest for "${resolvedVersion}" is not recorded in manifest.`,
        components: [id],
      });
    }

    installOrder.push({
      id: manifest.id,
      displayName: manifest.displayName,
      resolvedVersion,
      lifecycle: manifest.lifecycle,
      installable: manifest.distribution.installable,
      reason: node.reason,
      requiredBy: [...node.requiredBy].sort(),
      satisfiedConstraints: [...new Set(constraintRanges)].sort(),
      primaryDistribution: manifest.distribution.primary,
      installCommand: primaryInstall.installCommand,
      digest: primaryInstall.digest,
      manifestPath: relativePath,
    });
  }

  // Pairwise explicit incompatibilities
  const seenIncompatPairs = new Set();
  for (const id of [...activeIds].sort()) {
    const { manifest } = byId.get(id);
    for (const incompat of manifest.compatibility.incompatibleWith ?? []) {
      if (incompat.componentId && activeIds.has(incompat.componentId)) {
        const pairKey = [id, incompat.componentId].sort().join('::');
        if (!seenIncompatPairs.has(pairKey)) {
          seenIncompatPairs.add(pairKey);
          conflicts.push({
            code: 'EXPLICIT_INCOMPATIBILITY',
            message: `Component "${id}" declares incompatibility with "${incompat.componentId}": ${incompat.reason}`,
            components: [id, incompat.componentId].sort(),
          });
        }
      }
    }
  }

  // Optional integration suggestions not already in the resolved set
  const optionalSuggestions = [];
  const seenSuggestions = new Set();
  for (const id of [...activeIds].sort()) {
    const { manifest } = byId.get(id);
    for (const dep of manifest.dependencies.optional ?? []) {
      if (!dep.componentId || activeIds.has(dep.componentId)) continue;
      const key = `${id}->${dep.componentId}`;
      if (seenSuggestions.has(key)) continue;
      seenSuggestions.add(key);

      const integration = (manifest.compatibility.integratesWith ?? []).find(
        (item) => item.componentId === dep.componentId,
      );
      optionalSuggestions.push({
        from: id,
        componentId: dep.componentId,
        versionRange: dep.versionRange,
        purpose: dep.purpose,
        verified: integration ? integration.verified : false,
      });
    }
  }

  // Aggregate runtimes, runtime services, and container platform intersections
  const runtimeMap = new Map();
  const serviceMap = new Map();
  const allPlatforms = new Set();
  const containerPlatformSets = [];

  for (const id of [...activeIds].sort()) {
    const { manifest } = byId.get(id);

    for (const rt of manifest.requirements.runtimes ?? []) {
      const key = rt.name.toLowerCase();
      if (!runtimeMap.has(key)) {
        runtimeMap.set(key, {
          name: rt.name,
          requiredBy: new Set(),
          constraints: new Set(),
          required: false,
        });
      }
      const bucket = runtimeMap.get(key);
      bucket.requiredBy.add(id);
      if (rt.version) bucket.constraints.add(rt.version);
      if (rt.required) bucket.required = true;
    }

    for (const svc of manifest.dependencies.runtimeServices ?? []) {
      const key = svc.name.toLowerCase();
      if (!serviceMap.has(key)) {
        serviceMap.set(key, {
          name: svc.name,
          required: false,
          usedBy: new Set(),
          constraints: new Set(),
          purposes: new Set(),
        });
      }
      const bucket = serviceMap.get(key);
      bucket.usedBy.add(id);
      if (svc.required) bucket.required = true;
      if (svc.versionConstraint) bucket.constraints.add(svc.versionConstraint);
      bucket.purposes.add(svc.purpose);
    }

    const containerPlatforms = [];
    for (const platform of manifest.requirements.platforms ?? []) {
      allPlatforms.add(platform);
      if (CONTAINER_PLATFORM_REGEX.test(platform)) {
        containerPlatforms.push(platform);
      }
    }
    if (containerPlatforms.length > 0) {
      containerPlatformSets.push({ id, platforms: new Set(containerPlatforms) });
    }
  }

  let commonContainerPlatforms = [];
  let platformCompatible = true;
  if (containerPlatformSets.length > 0) {
    let intersection = new Set(containerPlatformSets[0].platforms);
    for (let i = 1; i < containerPlatformSets.length; i += 1) {
      intersection = new Set(
        [...intersection].filter((p) => containerPlatformSets[i].platforms.has(p)),
      );
    }
    commonContainerPlatforms = [...intersection].sort();
    if (commonContainerPlatforms.length === 0) {
      platformCompatible = false;
      conflicts.push({
        code: 'PLATFORM_MISMATCH',
        message: 'Selected components share no common container architecture platform.',
        components: containerPlatformSets.map((item) => item.id).sort(),
      });
    }
  }

  const runtimeRequirements = [...runtimeMap.values()]
    .map((entry) => ({
      name: entry.name,
      requiredBy: [...entry.requiredBy].sort(),
      constraints: [...entry.constraints].sort(),
      required: entry.required,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const runtimeServices = [...serviceMap.values()]
    .map((entry) => ({
      name: entry.name,
      required: entry.required,
      usedBy: [...entry.usedBy].sort(),
      constraints: [...entry.constraints].sort(),
      purposes: [...entry.purposes].sort(),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

  return {
    schemaVersion: REGISTRY_METADATA.schemaVersion,
    ok: conflicts.length === 0,
    requested,
    options: {
      includeOptional,
      strictInstallable,
    },
    installOrder,
    optionalSuggestions,
    runtimeRequirements,
    runtimeServices,
    platformCompatibility: {
      commonContainerPlatforms,
      allPlatforms: [...allPlatforms].sort(),
      compatible: platformCompatible,
    },
    conflicts,
    warnings,
  };
}

export async function resolveRegistryStack(rootDir, requestSpecs, options = {}) {
  const { manifestRecords } = await loadCanonicalCatalog(rootDir);
  return resolveComponentStack(manifestRecords, requestSpecs, options);
}

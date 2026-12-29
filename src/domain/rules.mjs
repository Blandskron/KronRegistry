import { REGISTRY_METADATA } from '../config/paths.mjs';
import { compareSemver, isValidSemver } from './semver.mjs';
import { isValidSemverRange } from './semver-range.mjs';

const CUSTOM_CAPABILITY_PATTERN = /^x\.[a-z0-9]+(?:-[a-z0-9]+)*(?:\.[a-z0-9]+(?:-[a-z0-9]+)*){1,3}$/;
const WARNING_FRESHNESS_DAYS = 90;
const ERROR_FRESHNESS_DAYS = 180;

function daysBetween(isoDate, referenceDate) {
  const verifiedMs = Date.parse(`${isoDate}T00:00:00Z`);
  const refMs = Date.UTC(
    referenceDate.getUTCFullYear(),
    referenceDate.getUTCMonth(),
    referenceDate.getUTCDate(),
  );
  return Math.floor((refMs - verifiedMs) / (1000 * 60 * 60 * 24));
}

export function validateTaxonomySemantics(taxonomy) {
  const errors = [];
  const categoryIds = new Set();
  const capabilityIds = new Set();

  for (const category of taxonomy.categories ?? []) {
    if (categoryIds.has(category.id)) {
      errors.push(`taxonomy: duplicate category id "${category.id}"`);
    }
    categoryIds.add(category.id);
  }

  for (const capability of taxonomy.capabilities ?? []) {
    if (capabilityIds.has(capability.id)) {
      errors.push(`taxonomy: duplicate capability id "${capability.id}"`);
    }
    capabilityIds.add(capability.id);
    if (!categoryIds.has(capability.domain)) {
      errors.push(
        `taxonomy: capability "${capability.id}" references unknown category domain "${capability.domain}"`,
      );
    }
  }

  return { errors, warnings: [], categoryIds, capabilityIds };
}

export function validateManifestPathParity(manifest, relativePath, options = {}) {
  const errors = [];
  const expectedId = `${manifest.namespace}/${manifest.name}`;
  if (manifest.id !== expectedId) {
    errors.push(`${relativePath}: id "${manifest.id}" must equal "${expectedId}"`);
  }

  const expectedPath = `catalog/v1/components/${manifest.namespace}/${manifest.name}/manifest.json`;
  if (relativePath !== expectedPath) {
    errors.push(`${relativePath}: manifest path must match "${expectedPath}"`);
  }

  const rawBase = options.baseUrl ?? options.registryPolicy?.canonicalBaseUrl ?? REGISTRY_METADATA.baseUrl;
  const baseUrl = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;
  const canonicalSchemaUrl = `${baseUrl}schemas/v1/component.schema.json`;
  const validSchemas = new Set([
    '../../../../../schemas/v1/component.schema.json',
    canonicalSchemaUrl,
  ]);
  if (!validSchemas.has(manifest.$schema)) {
    errors.push(
      `${relativePath}: $schema must reference "../../../../../schemas/v1/component.schema.json" or "${canonicalSchemaUrl}"`,
    );
  }

  return { errors, warnings: [] };
}

export function validateTaxonomyAlignment(manifest, relativePath, taxonomyIndex) {
  const errors = [];
  const warnings = [];

  if (!taxonomyIndex.categoryIds.has(manifest.category)) {
    errors.push(
      `${relativePath}: category "${manifest.category}" is not defined in catalog/v1/taxonomy.json`,
    );
  }

  const seenCapabilities = new Set();
  for (const capability of manifest.capabilities ?? []) {
    if (seenCapabilities.has(capability.id)) {
      errors.push(`${relativePath}: duplicate capability claim "${capability.id}"`);
    }
    seenCapabilities.add(capability.id);

    if (!taxonomyIndex.capabilityIds.has(capability.id)) {
      if (CUSTOM_CAPABILITY_PATTERN.test(capability.id)) {
        warnings.push(
          `${relativePath}: capability "${capability.id}" uses custom extension namespace not in core taxonomy`,
        );
      } else {
        errors.push(
          `${relativePath}: capability "${capability.id}" is not registered in catalog/v1/taxonomy.json (or prefixed with "x.<namespace>.")`,
        );
      }
    }
  }

  return { errors, warnings };
}

export function validateVersioningAndDistribution(manifest, relativePath) {
  const errors = [];
  const warnings = [];
  const versioning = manifest.versioning;
  const distribution = manifest.distribution;
  const versions = versioning.versions ?? [];

  const versionMap = new Map();
  for (const entry of versions) {
    if (versionMap.has(entry.version)) {
      errors.push(`${relativePath}: duplicate version entry "${entry.version}"`);
    }
    versionMap.set(entry.version, entry);
  }

  if (versions.length === 0) {
    if (versioning.latest !== null) {
      errors.push(`${relativePath}: versioning.latest must be null when versions array is empty`);
    }
    if (versioning.latestStable !== null) {
      errors.push(
        `${relativePath}: versioning.latestStable must be null when versions array is empty`,
      );
    }
  } else {
    if (versioning.latest === null) {
      errors.push(`${relativePath}: versioning.latest must be set when versions are declared`);
    } else if (!versionMap.has(versioning.latest)) {
      errors.push(
        `${relativePath}: versioning.latest "${versioning.latest}" is not declared in versioning.versions`,
      );
    }

    if (versioning.latestStable !== null) {
      const stableEntry = versionMap.get(versioning.latestStable);
      if (!stableEntry) {
        errors.push(
          `${relativePath}: versioning.latestStable "${versioning.latestStable}" is not declared in versioning.versions`,
        );
      } else if (stableEntry.channel !== 'stable') {
        errors.push(
          `${relativePath}: versioning.latestStable "${versioning.latestStable}" must have channel "stable" (got "${stableEntry.channel}")`,
        );
      } else if (stableEntry.yanked === true) {
        errors.push(
          `${relativePath}: versioning.latestStable "${versioning.latestStable}" cannot reference a yanked version`,
        );
      }
    }

    // Verify descending SemVer order when scheme === 'semver'
    if (versioning.scheme === 'semver') {
      for (let i = 1; i < versions.length; i += 1) {
        const prev = versions[i - 1].version;
        const curr = versions[i].version;
        if (isValidSemver(prev) && isValidSemver(curr) && compareSemver(prev, curr) < 0) {
          errors.push(
            `${relativePath}: versioning.versions must be ordered descending (${prev} appears before ${curr})`,
          );
        }
      }
    }
  }

  if (manifest.lifecycle === 'stable') {
    if (versioning.latestStable === null) {
      errors.push(`${relativePath}: lifecycle "stable" requires a non-null versioning.latestStable`);
    }
    if (!distribution.installable) {
      errors.push(`${relativePath}: lifecycle "stable" requires distribution.installable to be true`);
    }
  }

  if (manifest.lifecycle === 'in-development') {
    if (versioning.latestStable !== null) {
      errors.push(
        `${relativePath}: lifecycle "in-development" cannot declare a non-null versioning.latestStable`,
      );
    }
    if (!distribution.installable && manifest.governance.validation.status === 'verified') {
      errors.push(
        `${relativePath}: non-installable in-development component must use validation status "provisional" or "unverified"`,
      );
    }
  }

  const seenPackages = new Set();
  let hasReleasedPackage = false;
  let hasPrimaryMatch = false;

  for (const pkg of distribution.packages ?? []) {
    const pkgKey = `${pkg.registryType}::${pkg.identifier}`;
    if (seenPackages.has(pkgKey)) {
      errors.push(
        `${relativePath}: duplicate distribution package (${pkg.registryType}: ${pkg.identifier})`,
      );
    }
    seenPackages.add(pkgKey);

    if (pkg.registryType === distribution.primary) {
      hasPrimaryMatch = true;
    }

    if (pkg.version && pkg.version !== 'unreleased') {
      hasReleasedPackage = true;
      if (versions.length > 0 && !versionMap.has(pkg.version)) {
        errors.push(
          `${relativePath}: package "${pkg.identifier}" references undeclared version "${pkg.version}"`,
        );
      }
    }
  }

  if (distribution.primary !== 'remote' && !hasPrimaryMatch) {
    errors.push(
      `${relativePath}: distribution.primary "${distribution.primary}" has no matching entry in distribution.packages`,
    );
  }
  if (distribution.primary === 'remote' && (distribution.remotes ?? []).length === 0) {
    errors.push(
      `${relativePath}: distribution.primary "remote" requires at least one entry in distribution.remotes`,
    );
  }
  if (distribution.installable && !hasReleasedPackage && (distribution.remotes ?? []).length === 0) {
    errors.push(
      `${relativePath}: distribution.installable is true but no package declares a released version`,
    );
  }

  return { errors, warnings };
}

export function validateInterfacesAndFreshness(manifest, relativePath, options = {}) {
  const errors = [];
  const warnings = [];
  const referenceDate = options.referenceDate ?? new Date();

  const seenSkills = new Set();
  for (const skill of manifest.interfaces.skills ?? []) {
    if (seenSkills.has(skill.name)) {
      errors.push(`${relativePath}: duplicate skill name "${skill.name}"`);
    }
    seenSkills.add(skill.name);
  }

  for (const contract of manifest.interfaces.apiContracts ?? []) {
    if (!contract.url && !contract.endpointPath) {
      errors.push(
        `${relativePath}: apiContract "${contract.type}" must provide either "url" or "endpointPath"`,
      );
    }
  }

  const verifiedAt = manifest.governance.validation.verifiedAt;
  const ageDays = daysBetween(verifiedAt, referenceDate);
  if (ageDays < -1) {
    errors.push(
      `${relativePath}: governance.validation.verifiedAt "${verifiedAt}" cannot be in the future`,
    );
  } else if (ageDays > ERROR_FRESHNESS_DAYS) {
    errors.push(
      `${relativePath}: governance.validation.verifiedAt "${verifiedAt}" is ${ageDays} days old (exceeds ${ERROR_FRESHNESS_DAYS}-day freshness limit)`,
    );
  } else if (ageDays > WARNING_FRESHNESS_DAYS) {
    warnings.push(
      `${relativePath}: governance.validation.verifiedAt "${verifiedAt}" is ${ageDays} days old (review recommended after ${WARNING_FRESHNESS_DAYS} days)`,
    );
  }

  return { errors, warnings };
}

export function validateDependencyGraph(manifestRecords) {
  const errors = [];
  const warnings = [];
  const byId = new Map();

  for (const record of manifestRecords) {
    const id = record.manifest.id;
    if (byId.has(id)) {
      errors.push(
        `duplicate component id "${id}" in ${record.relativePath} and ${byId.get(id).relativePath}`,
      );
    } else {
      byId.set(id, record);
    }
  }

  const adjacency = new Map();
  for (const record of manifestRecords) {
    const { manifest, relativePath } = record;
    const reqEdges = [];

    for (const dep of manifest.dependencies.required ?? []) {
      if (dep.componentId) {
        if (!isValidSemverRange(dep.versionRange)) {
          errors.push(
            `${relativePath}: required dependency "${dep.componentId}" has invalid SemVer versionRange "${dep.versionRange}"`,
          );
        }
        if (dep.componentId === manifest.id) {
          errors.push(`${relativePath}: component cannot require itself ("${dep.componentId}")`);
        } else if (!byId.has(dep.componentId)) {
          errors.push(
            `${relativePath}: required dependency componentId "${dep.componentId}" does not exist in catalog`,
          );
        } else {
          reqEdges.push(dep.componentId);
        }
      }
    }

    for (const dep of manifest.dependencies.optional ?? []) {
      if (dep.componentId) {
        if (!isValidSemverRange(dep.versionRange)) {
          errors.push(
            `${relativePath}: optional dependency "${dep.componentId}" has invalid SemVer versionRange "${dep.versionRange}"`,
          );
        }
        if (dep.componentId === manifest.id) {
          errors.push(
            `${relativePath}: component cannot declare itself as optional dependency ("${dep.componentId}")`,
          );
        } else if (!byId.has(dep.componentId)) {
          errors.push(
            `${relativePath}: optional dependency componentId "${dep.componentId}" does not exist in catalog`,
          );
        }
      }
    }

    for (const integration of manifest.compatibility.integratesWith ?? []) {
      if (integration.componentId) {
        if (integration.componentId === manifest.id) {
          errors.push(
            `${relativePath}: integratesWith cannot reference self ("${integration.componentId}")`,
          );
        } else if (!byId.has(integration.componentId)) {
          errors.push(
            `${relativePath}: integratesWith componentId "${integration.componentId}" does not exist in catalog`,
          );
        }
      }
    }

    for (const incompatibility of manifest.compatibility.incompatibleWith ?? []) {
      if (incompatibility.componentId) {
        if (incompatibility.componentId === manifest.id) {
          errors.push(
            `${relativePath}: incompatibleWith cannot reference self ("${incompatibility.componentId}")`,
          );
        } else if (!byId.has(incompatibility.componentId)) {
          errors.push(
            `${relativePath}: incompatibleWith componentId "${incompatibility.componentId}" does not exist in catalog`,
          );
        }
      }
    }

    adjacency.set(manifest.id, reqEdges);
  }

  // Cycle detection via 3-color DFS on required component dependencies
  const color = new Map(); // 0=unvisited, 1=visiting, 2=visited
  function dfs(node, trail) {
    color.set(node, 1);
    for (const neighbor of adjacency.get(node) ?? []) {
      const state = color.get(neighbor) ?? 0;
      if (state === 1) {
        const cycleStart = trail.indexOf(neighbor);
        const cyclePath = [...trail.slice(cycleStart), neighbor].join(' -> ');
        errors.push(`circular required dependency detected: ${cyclePath}`);
      } else if (state === 0) {
        dfs(neighbor, [...trail, neighbor]);
      }
    }
    color.set(node, 2);
  }

  for (const id of adjacency.keys()) {
    if ((color.get(id) ?? 0) === 0) {
      dfs(id, [id]);
    }
  }

  return { errors, warnings };
}

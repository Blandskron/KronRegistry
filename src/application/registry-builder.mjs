import { REGISTRY_METADATA, createRegistryPaths } from '../config/paths.mjs';
import {
  discoverBlueprintFiles,
  discoverManifestFiles,
  fileExists,
  readJson,
  readText,
  writeJson,
  writeText,
} from '../io/json-store.mjs';
import { generateKnowledgeGraphProjection } from './knowledge-graph.mjs';
import { tokenizeText } from './query-engine.mjs';
import {
  generateRevocationsProjection,
  generateSnapshotProjection,
} from './trust-snapshot.mjs';

function buildFacetList(values) {
  const counts = new Map();
  for (const val of values) {
    counts.set(val, (counts.get(val) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) => a.value.localeCompare(b.value));
}

export function buildComponentSummary(manifest, relativePath, metadata = REGISTRY_METADATA) {
  const distributionTypes = [...new Set(manifest.distribution.packages.map((pkg) => pkg.registryType))].sort();
  if ((manifest.distribution.remotes ?? []).length > 0 && !distributionTypes.includes('remote')) {
    distributionTypes.push('remote');
    distributionTypes.sort();
  }

  return {
    id: manifest.id,
    namespace: manifest.namespace,
    name: manifest.name,
    displayName: manifest.displayName,
    summary: manifest.summary,
    category: manifest.category,
    componentType: manifest.componentType,
    lifecycle: manifest.lifecycle,
    installable: manifest.distribution.installable,
    standalone: manifest.compatibility.standalone,
    ecosystemIndependent: manifest.compatibility.ecosystemIndependent,
    latest: manifest.versioning.latest,
    latestStable: manifest.versioning.latestStable,
    capabilities: manifest.capabilities.map((cap) => cap.id).sort(),
    distributionTypes,
    license: manifest.governance.license,
    validationStatus: manifest.governance.validation.status,
    validationLevel: manifest.governance.validation.level,
    verifiedAt: manifest.governance.validation.verifiedAt,
    manifestPath: relativePath,
    manifestUrl: `${metadata.baseUrl}${relativePath}`,
    repository: manifest.vendor.repository,
    llmsTxt: manifest.interfaces.documentation.llmsTxt ?? null,
    skillsCount: (manifest.interfaces.skills ?? []).length,
  };
}

export function generateIndexProjection(manifestRecords, taxonomy, metadata = REGISTRY_METADATA) {
  const summaries = manifestRecords
    .map(({ manifest, relativePath }) => buildComponentSummary(manifest, relativePath, metadata))
    .sort((a, b) => a.id.localeCompare(b.id));

  return {
    $schema: '../../schemas/v1/index.schema.json',
    schemaVersion: metadata.schemaVersion,
    registry: {
      id: metadata.id,
      name: metadata.name,
      baseUrl: metadata.baseUrl,
      repository: metadata.repository,
    },
    taxonomyVersion: taxonomy.taxonomyVersion,
    componentCount: summaries.length,
    components: summaries,
  };
}

export function generateCapabilitiesProjection(manifestRecords, taxonomy, metadata = REGISTRY_METADATA) {
  const capabilityMap = new Map();

  for (const definition of taxonomy.capabilities) {
    capabilityMap.set(definition.id, {
      id: definition.id,
      domain: definition.domain,
      title: definition.title,
      description: definition.description,
      components: [],
    });
  }

  const sortedRecords = [...manifestRecords].sort((a, b) => a.manifest.id.localeCompare(b.manifest.id));
  for (const { manifest, relativePath } of sortedRecords) {
    for (const claim of manifest.capabilities) {
      if (!capabilityMap.has(claim.id)) {
        capabilityMap.set(claim.id, {
          id: claim.id,
          domain: manifest.category,
          title: claim.id,
          description: claim.summary,
          components: [],
        });
      }
      capabilityMap.get(claim.id).components.push({
        id: manifest.id,
        displayName: manifest.displayName,
        maturity: claim.maturity,
        lifecycle: manifest.lifecycle,
        installable: manifest.distribution.installable,
        manifestPath: relativePath,
        manifestUrl: `${metadata.baseUrl}${relativePath}`,
      });
    }
  }

  const capabilities = [...capabilityMap.values()]
    .filter((entry) => entry.components.length > 0)
    .sort((a, b) => a.id.localeCompare(b.id));

  return {
    schemaVersion: metadata.schemaVersion,
    taxonomyVersion: taxonomy.taxonomyVersion,
    capabilityCount: capabilities.length,
    capabilities,
  };
}

export function generateCategoriesProjection(manifestRecords, taxonomy, metadata = REGISTRY_METADATA) {
  const categoryMap = new Map();

  for (const category of taxonomy.categories) {
    categoryMap.set(category.id, {
      id: category.id,
      title: category.title,
      description: category.description,
      components: [],
    });
  }

  const sortedRecords = [...manifestRecords].sort((a, b) => a.manifest.id.localeCompare(b.manifest.id));
  for (const { manifest, relativePath } of sortedRecords) {
    const bucket = categoryMap.get(manifest.category);
    if (bucket) {
      bucket.components.push({
        id: manifest.id,
        displayName: manifest.displayName,
        summary: manifest.summary,
        lifecycle: manifest.lifecycle,
        installable: manifest.distribution.installable,
        latest: manifest.versioning.latest,
        manifestPath: relativePath,
        manifestUrl: `${metadata.baseUrl}${relativePath}`,
      });
    }
  }

  const categories = [...categoryMap.values()].sort((a, b) => a.id.localeCompare(b.id));

  return {
    schemaVersion: metadata.schemaVersion,
    taxonomyVersion: taxonomy.taxonomyVersion,
    categoryCount: categories.length,
    categories,
  };
}

export function generateSearchIndexProjection(manifestRecords, taxonomy, metadata = REGISTRY_METADATA) {
  const sortedRecords = [...manifestRecords].sort((a, b) => a.manifest.id.localeCompare(b.manifest.id));

  // Build deterministic controlled synonym table from taxonomy capability aliases
  const synonymSets = new Map();
  for (const def of taxonomy.capabilities ?? []) {
    const capId = def.id.toLowerCase();
    for (const rawAlias of def.aliases ?? []) {
      const alias = rawAlias.toLowerCase();
      if (!synonymSets.has(alias)) synonymSets.set(alias, new Set());
      synonymSets.get(alias).add(capId);
      for (const part of alias.split(/[-.]+/)) {
        if (part.length >= 2 && part !== alias) {
          if (!synonymSets.has(part)) synonymSets.set(part, new Set());
          synonymSets.get(part).add(capId);
        }
      }
    }
  }
  const synonyms = {};
  for (const key of [...synonymSets.keys()].sort()) {
    synonyms[key] = [...synonymSets.get(key)].sort();
  }

  const categoryValues = [];
  const capabilityValues = [];
  const lifecycleValues = [];
  const licenseValues = [];
  const protocolValues = [];
  const runtimeValues = [];
  const distributionValues = [];
  const platformValues = [];

  const documents = sortedRecords.map(({ manifest, relativePath }) => {
    const capabilities = [...new Set(manifest.capabilities.map((cap) => cap.id))].sort();
    const protocols = [
      ...new Set([
        ...(manifest.compatibility.protocols ?? []),
        ...manifest.capabilities.flatMap((cap) => cap.protocols ?? []),
      ]),
    ].sort();
    const standards = [...new Set(manifest.compatibility.standards ?? [])].sort();
    const runtimes = [...new Set(manifest.requirements.runtimes.map((rt) => rt.name.toLowerCase()))].sort();
    const platforms = [...new Set(manifest.requirements.platforms ?? [])].sort();
    const distributionTypes = [...new Set(manifest.distribution.packages.map((pkg) => pkg.registryType))].sort();
    if ((manifest.distribution.remotes ?? []).length > 0 && !distributionTypes.includes('remote')) {
      distributionTypes.push('remote');
      distributionTypes.sort();
    }
    const tags = [...new Set(manifest.tags ?? [])].sort();

    categoryValues.push(manifest.category);
    capabilityValues.push(...capabilities);
    lifecycleValues.push(manifest.lifecycle);
    licenseValues.push(manifest.governance.license);
    protocolValues.push(...protocols);
    runtimeValues.push(...runtimes);
    distributionValues.push(...distributionTypes);
    platformValues.push(...platforms);

    const tokenSource = [
      manifest.id,
      manifest.namespace,
      manifest.name,
      manifest.displayName,
      manifest.summary,
      manifest.description,
      manifest.category,
      manifest.componentType,
      manifest.lifecycle,
      manifest.governance.license,
      ...tags,
      ...capabilities,
      ...manifest.capabilities.map((cap) => cap.summary),
      ...protocols,
      ...standards,
      ...runtimes,
      ...distributionTypes,
    ].join(' ');

    return {
      id: manifest.id,
      namespace: manifest.namespace,
      name: manifest.name,
      displayName: manifest.displayName,
      summary: manifest.summary,
      category: manifest.category,
      componentType: manifest.componentType,
      lifecycle: manifest.lifecycle,
      installable: manifest.distribution.installable,
      standalone: manifest.compatibility.standalone,
      ecosystemIndependent: manifest.compatibility.ecosystemIndependent,
      latest: manifest.versioning.latest,
      latestStable: manifest.versioning.latestStable,
      license: manifest.governance.license,
      validationStatus: manifest.governance.validation.status,
      validationLevel: manifest.governance.validation.level,
      externalAudit: Boolean(manifest.governance.security?.externalAudit),
      hasDigest: (manifest.distribution.packages ?? []).some((pkg) => Boolean(pkg.digest)),
      hasAdvisories: Boolean(manifest.governance.security?.advisoriesUrl),
      hasApiContract: (manifest.interfaces.apiContracts ?? []).length > 0,
      evidenceCount: (manifest.governance.validation.evidence ?? []).length,
      verifiedAt: manifest.governance.validation.verifiedAt,
      capabilities,
      protocols,
      standards,
      runtimes,
      platforms,
      distributionTypes,
      tags,
      tokens: tokenizeText(tokenSource),
      manifestPath: relativePath,
      manifestUrl: `${metadata.baseUrl}${relativePath}`,
    };
  });

  return {
    $schema: '../../schemas/v1/search-index.schema.json',
    schemaVersion: metadata.schemaVersion,
    taxonomyVersion: taxonomy.taxonomyVersion,
    documentCount: documents.length,
    facets: {
      categories: buildFacetList(categoryValues),
      capabilities: buildFacetList(capabilityValues),
      lifecycles: buildFacetList(lifecycleValues),
      licenses: buildFacetList(licenseValues),
      protocols: buildFacetList(protocolValues),
      runtimes: buildFacetList(runtimeValues),
      distributionTypes: buildFacetList(distributionValues),
      platforms: buildFacetList(platformValues),
    },
    synonyms,
    documents,
  };
}

export function generateCompatibilityProjection(manifestRecords, metadata = REGISTRY_METADATA) {
  const sortedRecords = [...manifestRecords].sort((a, b) => a.manifest.id.localeCompare(b.manifest.id));
  const requiredByMap = new Map(sortedRecords.map(({ manifest }) => [manifest.id, []]));

  for (const { manifest } of sortedRecords) {
    for (const dep of manifest.dependencies.required ?? []) {
      if (dep.componentId && requiredByMap.has(dep.componentId)) {
        requiredByMap.get(dep.componentId).push(manifest.id);
      }
    }
  }

  const components = sortedRecords.map(({ manifest }) => ({
    id: manifest.id,
    displayName: manifest.displayName,
    lifecycle: manifest.lifecycle,
    installable: manifest.distribution.installable,
    standalone: manifest.compatibility.standalone,
    ecosystemIndependent: manifest.compatibility.ecosystemIndependent,
    latest: manifest.versioning.latest,
    latestStable: manifest.versioning.latestStable,
    availableVersions: (manifest.versioning.versions ?? [])
      .filter((entry) => entry.yanked !== true)
      .map((entry) => entry.version),
    platforms: [...new Set(manifest.requirements.platforms ?? [])].sort(),
    protocols: [...new Set(manifest.compatibility.protocols ?? [])].sort(),
    requiredComponents: (manifest.dependencies.required ?? [])
      .filter((dep) => Boolean(dep.componentId))
      .map((dep) => ({
        componentId: dep.componentId,
        versionRange: dep.versionRange,
        purpose: dep.purpose,
      }))
      .sort((a, b) => a.componentId.localeCompare(b.componentId)),
    optionalComponents: (manifest.dependencies.optional ?? [])
      .filter((dep) => Boolean(dep.componentId))
      .map((dep) => ({
        componentId: dep.componentId,
        versionRange: dep.versionRange,
        purpose: dep.purpose,
      }))
      .sort((a, b) => a.componentId.localeCompare(b.componentId)),
    requiredBy: [...new Set(requiredByMap.get(manifest.id) ?? [])].sort(),
    runtimeServices: (manifest.dependencies.runtimeServices ?? [])
      .map((svc) => ({
        name: svc.name,
        required: svc.required,
        ...(svc.versionConstraint ? { versionConstraint: svc.versionConstraint } : {}),
        purpose: svc.purpose,
      }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    integratesWith: (manifest.compatibility.integratesWith ?? [])
      .map((item) => ({
        ...(item.componentId ? { componentId: item.componentId } : {}),
        target: item.target,
        relationship: item.relationship,
        verified: item.verified,
        ...(item.notes ? { notes: item.notes } : {}),
      }))
      .sort((a, b) => a.target.localeCompare(b.target)),
    incompatibleWith: (manifest.compatibility.incompatibleWith ?? [])
      .map((item) => ({
        ...(item.componentId ? { componentId: item.componentId } : {}),
        target: item.target,
        reason: item.reason,
      }))
      .sort((a, b) => a.target.localeCompare(b.target)),
  }));

  return {
    $schema: '../../schemas/v1/compatibility.schema.json',
    schemaVersion: metadata.schemaVersion,
    componentCount: components.length,
    components,
  };
}

export function generateBlueprintsProjection(blueprintRecords, metadata = REGISTRY_METADATA) {
  const sorted = [...(blueprintRecords ?? [])].sort((a, b) =>
    a.blueprint.id.localeCompare(b.blueprint.id),
  );

  const blueprints = sorted.map(({ blueprint, relativePath }) => {
    const requiredCapabilities = [
      ...new Set(
        blueprint.slots
          .filter((slot) => slot.required)
          .flatMap((slot) => slot.requiredCapabilities),
      ),
    ].sort();
    const defaultComponents = [
      ...new Set(blueprint.slots.map((slot) => slot.defaultBinding.componentId)),
    ].sort();

    return {
      id: blueprint.id,
      namespace: blueprint.namespace,
      name: blueprint.name,
      displayName: blueprint.displayName,
      summary: blueprint.summary,
      version: blueprint.version,
      maturity: blueprint.maturity,
      architecturePattern: blueprint.architecturePattern,
      requiredCapabilities,
      slots: blueprint.slots.map((slot) => ({
        id: slot.id,
        required: slot.required,
        requiredCapabilities: [...slot.requiredCapabilities].sort(),
        defaultComponentId: slot.defaultBinding.componentId,
        defaultVersionRange: slot.defaultBinding.versionRange,
      })),
      defaultComponents,
      validationStatus: blueprint.governance.validation.status,
      verifiedAt: blueprint.governance.validation.verifiedAt,
      blueprintPath: relativePath,
      blueprintUrl: `${metadata.baseUrl}${relativePath}`,
    };
  });

  return {
    $schema: '../../schemas/v1/blueprints.schema.json',
    schemaVersion: metadata.schemaVersion,
    blueprintCount: blueprints.length,
    blueprints,
  };
}

export function generateDiscoveryDocument(metadata = REGISTRY_METADATA) {
  const base = metadata.baseUrl;
  return {
    $schema: '../schemas/v1/discovery.schema.json',
    schemaVersion: metadata.schemaVersion,
    registry: {
      id: metadata.id,
      name: metadata.name,
      description: metadata.description,
      baseUrl: base,
      repository: metadata.repository,
      maintainer: metadata.maintainer,
    },
    endpoints: {
      portal: base,
      openApi: `${base}api/v1/openapi.json`,
      index: `${base}registry/v1/index.json`,
      capabilities: `${base}registry/v1/capabilities.json`,
      categories: `${base}registry/v1/categories.json`,
      searchIndex: `${base}registry/v1/search-index.json`,
      compatibility: `${base}registry/v1/compatibility.json`,
      blueprints: `${base}registry/v1/blueprints.json`,
      graph: `${base}registry/v1/graph.json`,
      snapshot: `${base}registry/v1/snapshot.json`,
      revocations: `${base}registry/v1/revocations.json`,
      taxonomy: `${base}catalog/v1/taxonomy.json`,
      llmsTxt: `${base}llms.txt`,
      componentManifestTemplate: `${base}catalog/v1/components/{namespace}/{name}/manifest.json`,
      blueprintTemplate: `${base}catalog/v1/blueprints/{namespace}/{name}/blueprint.json`,
    },
    schemas: {
      component: `${base}schemas/v1/component.schema.json`,
      index: `${base}schemas/v1/index.schema.json`,
      taxonomy: `${base}schemas/v1/taxonomy.schema.json`,
      discovery: `${base}schemas/v1/discovery.schema.json`,
      searchIndex: `${base}schemas/v1/search-index.schema.json`,
      compatibility: `${base}schemas/v1/compatibility.schema.json`,
      resolutionPlan: `${base}schemas/v1/resolution-plan.schema.json`,
      blueprint: `${base}schemas/v1/blueprint.schema.json`,
      blueprints: `${base}schemas/v1/blueprints.schema.json`,
      federation: `${base}schemas/v1/federation.schema.json`,
      capabilities: `${base}schemas/v1/capabilities.schema.json`,
      categories: `${base}schemas/v1/categories.schema.json`,
      graph: `${base}schemas/v1/graph.schema.json`,
      lockfile: `${base}schemas/v1/lockfile.schema.json`,
      snapshot: `${base}schemas/v1/snapshot.schema.json`,
      revocations: `${base}schemas/v1/revocations.schema.json`,
    },
  };
}

export function generateLlmsTxt(indexProjection, blueprintsProjection, metadata = REGISTRY_METADATA) {
  const base = metadata.baseUrl;
  const blueprintCount = blueprintsProjection?.blueprintCount ?? 0;
  const lines = [
    `# ${metadata.name}`,
    '',
    `> ${metadata.description}`,
    '',
    'This file is generated deterministically from canonical component manifests and blueprints under `catalog/v1/`. Do not edit manually.',
    '',
    '## Machine Discovery Entry Points',
    '',
    `- [Well-Known Discovery](${base}.well-known/kronregistry.json): Static endpoints and JSON Schema URLs.`,
    `- [Web Catalog Explorer](${base}): Accessible static-first browser explorer.`,
    `- [Read-Only HTTP API OpenAPI 3.1.0](${base}api/v1/openapi.json): Stateless REST API contract.`,
    `- [Compact Catalog Index](${base}registry/v1/index.json): Abbreviated metadata for all registered components (${indexProjection.componentCount} total).`,
    `- [Static Search Index](${base}registry/v1/search-index.json): Normalized search tokens and multi-facet discovery counts.`,
    `- [Compatibility Matrix](${base}registry/v1/compatibility.json): Precomputed dependency, integration, incompatibility, and platform matrix.`,
    `- [Application Blueprints Index](${base}registry/v1/blueprints.json): Reusable capability-slot application architectures (${blueprintCount} total).`,
    `- [Static Knowledge Graph](${base}registry/v1/graph.json): Typed relations across components, capabilities, standards, artifacts, and blueprints.`,
    `- [TUF-Lite Integrity Snapshot](${base}registry/v1/snapshot.json): Deterministic SHA-256 hashes covering all static projections and manifests.`,
    `- [Revocations List](${base}registry/v1/revocations.json): Quarantine and revocation feed for compromised or withdrawn entries.`,
    `- [Capabilities Index](${base}registry/v1/capabilities.json): Inverted capability-to-component lookup.`,
    `- [Categories Index](${base}registry/v1/categories.json): Category-grouped catalog view.`,
    `- [Taxonomy](${base}catalog/v1/taxonomy.json): Controlled categories and capability identifiers (v${indexProjection.taxonomyVersion}).`,
    '',
    '## JSON Schemas (Draft 2020-12)',
    '',
    `- [Component Manifest Schema v1](${base}schemas/v1/component.schema.json)`,
    `- [Catalog Index Schema v1](${base}schemas/v1/index.schema.json)`,
    `- [Search Index Schema v1](${base}schemas/v1/search-index.schema.json)`,
    `- [Compatibility Matrix Schema v1](${base}schemas/v1/compatibility.schema.json)`,
    `- [Resolution Plan Schema v1](${base}schemas/v1/resolution-plan.schema.json)`,
    `- [Blueprint Schema v1](${base}schemas/v1/blueprint.schema.json)`,
    `- [Blueprints Index Schema v1](${base}schemas/v1/blueprints.schema.json)`,
    `- [Federation Schema v1](${base}schemas/v1/federation.schema.json)`,
    `- [Knowledge Graph Schema v1](${base}schemas/v1/graph.schema.json)`,
    `- [Composition Lockfile Schema v1](${base}schemas/v1/lockfile.schema.json)`,
    `- [TUF-Lite Snapshot Schema v1](${base}schemas/v1/snapshot.schema.json)`,
    `- [Revocations Schema v1](${base}schemas/v1/revocations.schema.json)`,
    `- [Capabilities Index Schema v1](${base}schemas/v1/capabilities.schema.json)`,
    `- [Categories Index Schema v1](${base}schemas/v1/categories.schema.json)`,
    `- [Taxonomy Schema v1](${base}schemas/v1/taxonomy.schema.json)`,
    `- [Discovery Schema v1](${base}schemas/v1/discovery.schema.json)`,
    '',
    '## Registered Components',
    '',
  ];

  for (const component of indexProjection.components) {
    const versionLabel = component.latest ? `v${component.latest}` : 'unreleased';
    const installState = component.installable ? 'installable' : 'not-installable';
    lines.push(
      `- [${component.displayName} (\`${component.id}\`)](${component.manifestUrl}): ${component.summary} [${component.lifecycle}, ${versionLabel}, ${installState}, ${component.license}]`,
    );
  }

  if (blueprintsProjection && blueprintsProjection.blueprints.length > 0) {
    lines.push('', '## Reusable Application Blueprints', '');
    for (const bp of blueprintsProjection.blueprints) {
      lines.push(
        `- [${bp.displayName} (\`${bp.id}\`)](${bp.blueprintUrl}): ${bp.summary} [${bp.maturity}, v${bp.version}, slots: ${bp.slots.map((s) => s.id).join(', ')}]`,
      );
    }
  }

  lines.push(
    '',
    '## Documentation',
    '',
    `- [Open Registry Specification v1.0](${metadata.repository}/blob/main/docs/SPECIFICATION.md): Vendor-neutral RFC-2119 specification and Core/Security/Composition conformance levels.`,
    `- [Agent Integration Guide](${metadata.repository}/blob/main/docs/AGENT_GUIDE.md): Step-by-step discovery, search, MCP server, SDK/CLI, blueprint evaluation, and dependency resolution workflow for AI agents.`,
    `- [Manifest & Blueprint Specification v1](${metadata.repository}/blob/main/docs/MANIFEST_SPEC.md): Normative component manifest and capability-slot blueprint contracts and validation rules.`,
    `- [Architecture](${metadata.repository}/blob/main/docs/ARCHITECTURE.md): Static JSON + GitHub Pages registry design and zero-dependency SOLID modules.`,
    `- [Governance, Federation & Operations](${metadata.repository}/blob/main/docs/GOVERNANCE.md): Trust Ladder L0-L3, namespace ownership, OSI SPDX allowlist, TUF-lite federation, and operational posture.`,
    `- [Architectural Decisions (ADRs)](${metadata.repository}/blob/main/docs/DECISIONS.md): Consolidated ADR ledger (ADR-0001 through ADR-0013).`,
    `- [Roadmap](${metadata.repository}/blob/main/ROADMAP.md): Completed v1.3.0 baseline, ongoing Track A/B operations, and adoption-gated Track C scaling thresholds.`,
    '',
  );

  return lines.join('\n');
}

export async function loadCanonicalCatalog(rootDir) {
  const paths = createRegistryPaths(rootDir);
  const taxonomy = await readJson(paths.taxonomyFile);
  const canonicalRevocations = (await fileExists(paths.canonicalRevocationsFile))
    ? await readJson(paths.canonicalRevocationsFile)
    : { revocations: [] };
  const [manifestFiles, blueprintFiles] = await Promise.all([
    discoverManifestFiles(paths.componentsDir, paths.root),
    discoverBlueprintFiles(paths.blueprintsDir, paths.root),
  ]);

  const manifestRecords = [];
  for (const file of manifestFiles) {
    const manifest = await readJson(file.absolutePath);
    manifestRecords.push({
      ...file,
      manifest,
    });
  }

  const blueprintRecords = [];
  for (const file of blueprintFiles) {
    const blueprint = await readJson(file.absolutePath);
    blueprintRecords.push({
      ...file,
      blueprint,
    });
  }

  return { paths, taxonomy, canonicalRevocations, manifestRecords, blueprintRecords };
}

export async function collectSnapshotTargetMap(
  paths,
  manifestRecords,
  blueprintRecords,
  projections,
) {
  const targets = new Map();

  for (const [relPath, obj] of Object.entries(projections)) {
    targets.set(relPath, `${JSON.stringify(obj, null, 2)}\n`);
  }

  targets.set('catalog/v1/taxonomy.json', await readText(paths.taxonomyFile));
  for (const rec of manifestRecords) {
    targets.set(rec.relativePath, await readText(rec.absolutePath));
  }
  for (const rec of blueprintRecords) {
    targets.set(rec.relativePath, await readText(rec.absolutePath));
  }

  return targets;
}

export async function buildRegistryProjections(rootDir, options = {}) {
  const { write = true, metadata = REGISTRY_METADATA } = options;
  const { paths, taxonomy, canonicalRevocations, manifestRecords, blueprintRecords } =
    await loadCanonicalCatalog(rootDir);

  const index = generateIndexProjection(manifestRecords, taxonomy, metadata);
  const capabilities = generateCapabilitiesProjection(manifestRecords, taxonomy, metadata);
  const categories = generateCategoriesProjection(manifestRecords, taxonomy, metadata);
  const searchIndex = generateSearchIndexProjection(manifestRecords, taxonomy, metadata);
  const compatibility = generateCompatibilityProjection(manifestRecords, metadata);
  const blueprints = generateBlueprintsProjection(blueprintRecords, metadata);
  const graph = generateKnowledgeGraphProjection(manifestRecords, blueprintRecords, metadata);
  const revocations = generateRevocationsProjection(canonicalRevocations, metadata);
  const discovery = generateDiscoveryDocument(metadata);
  const llmsTxt = generateLlmsTxt(index, blueprints, metadata);

  const snapshotTargets = await collectSnapshotTargetMap(paths, manifestRecords, blueprintRecords, {
    'registry/v1/index.json': index,
    'registry/v1/capabilities.json': capabilities,
    'registry/v1/categories.json': categories,
    'registry/v1/search-index.json': searchIndex,
    'registry/v1/compatibility.json': compatibility,
    'registry/v1/blueprints.json': blueprints,
    'registry/v1/graph.json': graph,
    'registry/v1/revocations.json': revocations,
  });
  const snapshot = generateSnapshotProjection(snapshotTargets, metadata);

  if (write) {
    await Promise.all([
      writeJson(paths.indexFile, index),
      writeJson(paths.capabilitiesFile, capabilities),
      writeJson(paths.categoriesFile, categories),
      writeJson(paths.searchIndexFile, searchIndex),
      writeJson(paths.compatibilityFile, compatibility),
      writeJson(paths.blueprintsFile, blueprints),
      writeJson(paths.graphFile, graph),
      writeJson(paths.revocationsFile, revocations),
      writeJson(paths.snapshotFile, snapshot),
      writeJson(paths.wellKnownFile, discovery),
      writeText(paths.llmsTxtFile, llmsTxt),
    ]);
  }

  return {
    paths,
    index,
    capabilities,
    categories,
    searchIndex,
    compatibility,
    blueprints,
    graph,
    revocations,
    snapshot,
    discovery,
    llmsTxt,
  };
}

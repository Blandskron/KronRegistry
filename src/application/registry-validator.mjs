import { REGISTRY_METADATA, createRegistryPaths } from '../config/paths.mjs';
import {
  validateBlueprintBindings,
  validateBlueprintFreshness,
  validateBlueprintPathParity,
  validateBlueprintTaxonomyAndSlots,
} from '../domain/blueprint-rules.mjs';
import {
  validateDependencyGraph,
  validateInterfacesAndFreshness,
  validateManifestPathParity,
  validateTaxonomyAlignment,
  validateTaxonomySemantics,
  validateVersioningAndDistribution,
} from '../domain/rules.mjs';
import {
  discoverBlueprintFiles,
  discoverManifestFiles,
  discoverSkillFiles,
  fileExists,
  readJson,
  readText,
} from '../io/json-store.mjs';
import { validateSkillDocument } from '../domain/skill-validator.mjs';
import {
  lintManifestSecurity,
  scanIndirectPromptInjection,
  validateTyposquatting,
} from '../domain/security-linter.mjs';
import { validateContributionSubmission } from '../domain/verification-rules.mjs';
import { validateJsonSchema } from '../schema/validator.mjs';
import { evaluateBlueprint } from './blueprint-resolver.mjs';
import { generateKnowledgeGraphProjection } from './knowledge-graph.mjs';
import {
  collectSnapshotTargetMap,
  generateBlueprintsProjection,
  generateCapabilitiesProjection,
  generateCategoriesProjection,
  generateCompatibilityProjection,
  generateDiscoveryDocument,
  generateIndexProjection,
  generateLlmsTxt,
  generateSearchIndexProjection,
} from './registry-builder.mjs';
import {
  generateRevocationsProjection,
  generateSnapshotProjection,
} from './trust-snapshot.mjs';

function normalizeNewlines(text) {
  return text.replaceAll('\r\n', '\n');
}

export async function validateRegistry(rootDir, options = {}) {
  const {
    checkParity = true,
    referenceDate = new Date(),
    metadata = REGISTRY_METADATA,
    registryPolicy,
  } = options;
  const policyOptions = {
    baseUrl: metadata.baseUrl,
    ...(registryPolicy ? { registryPolicy } : {}),
  };

  const paths = createRegistryPaths(rootDir);
  const errors = [];
  const warnings = [];

  // 1. Load schemas
  let componentSchema;
  let taxonomySchema;
  let indexSchema;
  let discoverySchema;
  let searchIndexSchema;
  let compatibilitySchema;
  let blueprintSchema;
  let blueprintsSchema;
  let federationSchema;
  let resolutionPlanSchema;
  let capabilitiesSchema;
  let categoriesSchema;
  let graphSchema;
  let snapshotSchema;
  let revocationsSchema;

  try {
    [
      componentSchema,
      taxonomySchema,
      indexSchema,
      discoverySchema,
      searchIndexSchema,
      compatibilitySchema,
      blueprintSchema,
      blueprintsSchema,
      federationSchema,
      resolutionPlanSchema,
      capabilitiesSchema,
      categoriesSchema,
      graphSchema,
      snapshotSchema,
      revocationsSchema,
    ] = await Promise.all([
      readJson(paths.componentSchema),
      readJson(paths.taxonomySchema),
      readJson(paths.indexSchema),
      readJson(paths.discoverySchema),
      readJson(paths.searchIndexSchema),
      readJson(paths.compatibilitySchema),
      readJson(paths.blueprintSchema),
      readJson(paths.blueprintsSchema),
      readJson(paths.federationSchema),
      readJson(paths.resolutionPlanSchema),
      readJson(paths.capabilitiesSchema),
      readJson(paths.categoriesSchema),
      readJson(paths.graphSchema),
      readJson(paths.snapshotSchema),
      readJson(paths.revocationsSchema),
    ]);
  } catch (error) {
    return {
      ok: false,
      errors: [`Failed to load JSON Schemas: ${error.message}`],
      warnings,
      stats: { components: 0, blueprints: 0, capabilities: 0, categories: 0 },
    };
  }

  // 2. Load and validate taxonomy
  let taxonomy;
  try {
    taxonomy = await readJson(paths.taxonomyFile);
  } catch (error) {
    return {
      ok: false,
      errors: [`Failed to load taxonomy: ${error.message}`],
      warnings,
      stats: { components: 0, blueprints: 0, capabilities: 0, categories: 0 },
    };
  }

  for (const err of validateJsonSchema(taxonomy, taxonomySchema)) {
    errors.push(`catalog/v1/taxonomy.json ${err}`);
  }

  const taxonomyIndex = validateTaxonomySemantics(taxonomy);
  errors.push(...taxonomyIndex.errors);
  warnings.push(...taxonomyIndex.warnings);

  // 3. Discover and validate component manifests
  const manifestFiles = await discoverManifestFiles(paths.componentsDir, paths.root);
  if (manifestFiles.length === 0) {
    errors.push('catalog/v1/components: no component manifests found');
  }

  const manifestRecords = [];
  for (const file of manifestFiles) {
    let manifest;
    try {
      manifest = await readJson(file.absolutePath);
    } catch (error) {
      errors.push(`${file.relativePath}: ${error.message}`);
      continue;
    }

    const schemaErrors = validateJsonSchema(manifest, componentSchema);
    for (const err of schemaErrors) {
      errors.push(`${file.relativePath} ${err}`);
    }

    if (schemaErrors.length === 0) {
      manifestRecords.push({ ...file, manifest });

      const ruleResults = [
        validateManifestPathParity(manifest, file.relativePath, policyOptions),
        validateTaxonomyAlignment(manifest, file.relativePath, taxonomyIndex),
        validateVersioningAndDistribution(manifest, file.relativePath),
        validateInterfacesAndFreshness(manifest, file.relativePath, { referenceDate }),
        validateContributionSubmission(manifest, file.relativePath, policyOptions),
        lintManifestSecurity(manifest, file.relativePath),
      ];

      for (const result of ruleResults) {
        errors.push(...result.errors);
        warnings.push(...result.warnings);
      }
    }
  }

  // 4. Cross-manifest dependency graph and typosquatting checks
  const graphResult = validateDependencyGraph(manifestRecords);
  errors.push(...graphResult.errors);
  warnings.push(...graphResult.warnings);

  const typoResult = validateTyposquatting(manifestRecords);
  errors.push(...typoResult.errors);
  warnings.push(...typoResult.warnings);

  // 5. Discover and validate blueprints (schema + semantic rules + Cycle 3 resolver check)
  const manifestById = new Map(manifestRecords.map((record) => [record.manifest.id, record]));
  const blueprintFiles = await discoverBlueprintFiles(paths.blueprintsDir, paths.root);
  const blueprintRecords = [];
  const seenBlueprintIds = new Set();

  for (const file of blueprintFiles) {
    let blueprint;
    try {
      blueprint = await readJson(file.absolutePath);
    } catch (error) {
      errors.push(`${file.relativePath}: ${error.message}`);
      continue;
    }

    const schemaErrors = validateJsonSchema(blueprint, blueprintSchema);
    for (const err of schemaErrors) {
      errors.push(`${file.relativePath} ${err}`);
    }

    if (schemaErrors.length === 0) {
      if (seenBlueprintIds.has(blueprint.id)) {
        errors.push(`${file.relativePath}: duplicate blueprint id "${blueprint.id}"`);
      }
      seenBlueprintIds.add(blueprint.id);

      const bpRecord = { ...file, blueprint };
      blueprintRecords.push(bpRecord);

      const bpRuleResults = [
        validateBlueprintPathParity(blueprint, file.relativePath, policyOptions),
        validateBlueprintTaxonomyAndSlots(blueprint, file.relativePath, taxonomyIndex),
        validateBlueprintBindings(blueprint, file.relativePath, manifestById),
        validateBlueprintFreshness(blueprint, file.relativePath, { referenceDate }),
        scanIndirectPromptInjection(blueprint, file.relativePath),
      ];

      let bpHadRuleErrors = false;
      for (const result of bpRuleResults) {
        if (result.errors.length > 0) bpHadRuleErrors = true;
        errors.push(...result.errors);
        warnings.push(...result.warnings);
      }

      if (!bpHadRuleErrors) {
        // Verify default required and full (required + optional) bindings resolve conflict-free
        const requiredEval = evaluateBlueprint(bpRecord, manifestRecords, {
          includeOptional: false,
          strictInstallable: true,
        });
        for (const conflict of requiredEval.conflicts) {
          errors.push(
            `${file.relativePath}: required blueprint resolution conflict [${conflict.code}]: ${conflict.message}`,
          );
        }

        const fullEval = evaluateBlueprint(bpRecord, manifestRecords, {
          includeOptional: true,
          strictInstallable: true,
        });
        for (const conflict of fullEval.conflicts) {
          errors.push(
            `${file.relativePath}: full blueprint resolution conflict [${conflict.code}]: ${conflict.message}`,
          );
        }
        for (const planErr of validateJsonSchema(fullEval.resolution, resolutionPlanSchema)) {
          errors.push(`${file.relativePath}: resolution plan schema mismatch ${planErr}`);
        }
      }
    }
  }

  // 6. Validate Agent Skills under skills/*/SKILL.md (when present)
  const skillFiles = await discoverSkillFiles(paths.skillsDir, paths.root);
  for (const file of skillFiles) {
    const content = await readText(file.absolutePath);
    const skillRes = validateSkillDocument(content, file.relativePath);
    errors.push(...skillRes.errors);
    warnings.push(...skillRes.warnings);
  }

  // 6b. Validate OpenAPI 3.1.0 specification when present
  if (await fileExists(paths.openApiFile)) {
    try {
      const openApi = await readJson(paths.openApiFile);
      if (openApi.openapi !== '3.1.0' || !openApi.paths || typeof openApi.paths !== 'object') {
        errors.push('api/v1/openapi.json: must declare openapi "3.1.0" and a paths object');
      }
    } catch (error) {
      errors.push(`api/v1/openapi.json: ${error.message}`);
    }
  }

  // 6c. Validate reference federation example against federation.schema.json when present
  if (paths.federationExampleFile && (await fileExists(paths.federationExampleFile))) {
    try {
      const fedExample = await readJson(paths.federationExampleFile);
      for (const err of validateJsonSchema(fedExample, federationSchema)) {
        errors.push(`examples/federation.example.json ${err}`);
      }
    } catch (error) {
      errors.push(`examples/federation.example.json: ${error.message}`);
    }
  }

  // 6d. Validate MCP Registry server.json metadata basics when present
  if (await fileExists(paths.mcpServerManifest)) {
    try {
      const serverJson = await readJson(paths.mcpServerManifest);
      if (typeof serverJson.name !== 'string' || !serverJson.name.includes('/')) {
        errors.push('server.json: must declare reverse-DNS "name"');
      }
      if (typeof serverJson.description !== 'string' || serverJson.description.length > 100) {
        errors.push('server.json: description must be a string of at most 100 characters');
      }
      if (!Array.isArray(serverJson.packages) || serverJson.packages.length === 0) {
        errors.push('server.json: must declare at least one package entry');
      }
    } catch (error) {
      errors.push(`server.json: ${error.message}`);
    }
  }

  // 6e. Validate canonical revocations file when present
  let canonicalRevocations = { revocations: [] };
  if (await fileExists(paths.canonicalRevocationsFile)) {
    try {
      canonicalRevocations = await readJson(paths.canonicalRevocationsFile);
      for (const err of validateJsonSchema(canonicalRevocations, revocationsSchema)) {
        errors.push(`catalog/v1/revocations.json ${err}`);
      }
    } catch (error) {
      errors.push(`catalog/v1/revocations.json: ${error.message}`);
    }
  }

  // 7. Generated projections schema & byte-parity checks
  if (checkParity && errors.length === 0) {
    const expectedIndex = generateIndexProjection(manifestRecords, taxonomy, metadata);
    const expectedCapabilities = generateCapabilitiesProjection(manifestRecords, taxonomy, metadata);
    const expectedCategories = generateCategoriesProjection(manifestRecords, taxonomy, metadata);
    const expectedSearchIndex = generateSearchIndexProjection(manifestRecords, taxonomy, metadata);
    const expectedCompatibility = generateCompatibilityProjection(manifestRecords, metadata);
    const expectedBlueprints = generateBlueprintsProjection(blueprintRecords, metadata);
    const expectedGraph = generateKnowledgeGraphProjection(manifestRecords, blueprintRecords, metadata);
    const expectedRevocations = generateRevocationsProjection(canonicalRevocations, metadata);
    const expectedDiscovery = generateDiscoveryDocument(metadata);
    const expectedLlmsTxt = generateLlmsTxt(expectedIndex, expectedBlueprints, metadata);
    const snapshotTargets = await collectSnapshotTargetMap(paths, manifestRecords, blueprintRecords, {
      'registry/v1/index.json': expectedIndex,
      'registry/v1/capabilities.json': expectedCapabilities,
      'registry/v1/categories.json': expectedCategories,
      'registry/v1/search-index.json': expectedSearchIndex,
      'registry/v1/compatibility.json': expectedCompatibility,
      'registry/v1/blueprints.json': expectedBlueprints,
      'registry/v1/graph.json': expectedGraph,
      'registry/v1/revocations.json': expectedRevocations,
    });
    const expectedSnapshot = generateSnapshotProjection(snapshotTargets, metadata);

    for (const err of validateJsonSchema(expectedIndex, indexSchema)) {
      errors.push(`registry/v1/index.json (generated) ${err}`);
    }
    for (const err of validateJsonSchema(expectedCapabilities, capabilitiesSchema)) {
      errors.push(`registry/v1/capabilities.json (generated) ${err}`);
    }
    for (const err of validateJsonSchema(expectedCategories, categoriesSchema)) {
      errors.push(`registry/v1/categories.json (generated) ${err}`);
    }
    for (const err of validateJsonSchema(expectedSearchIndex, searchIndexSchema)) {
      errors.push(`registry/v1/search-index.json (generated) ${err}`);
    }
    for (const err of validateJsonSchema(expectedCompatibility, compatibilitySchema)) {
      errors.push(`registry/v1/compatibility.json (generated) ${err}`);
    }
    for (const err of validateJsonSchema(expectedBlueprints, blueprintsSchema)) {
      errors.push(`registry/v1/blueprints.json (generated) ${err}`);
    }
    for (const err of validateJsonSchema(expectedGraph, graphSchema)) {
      errors.push(`registry/v1/graph.json (generated) ${err}`);
    }
    for (const err of validateJsonSchema(expectedRevocations, revocationsSchema)) {
      errors.push(`registry/v1/revocations.json (generated) ${err}`);
    }
    for (const err of validateJsonSchema(expectedSnapshot, snapshotSchema)) {
      errors.push(`registry/v1/snapshot.json (generated) ${err}`);
    }
    for (const err of validateJsonSchema(expectedDiscovery, discoverySchema)) {
      errors.push(`.well-known/kronregistry.json (generated) ${err}`);
    }

    const expectedFiles = [
      {
        label: 'registry/v1/index.json',
        filePath: paths.indexFile,
        content: `${JSON.stringify(expectedIndex, null, 2)}\n`,
      },
      {
        label: 'registry/v1/capabilities.json',
        filePath: paths.capabilitiesFile,
        content: `${JSON.stringify(expectedCapabilities, null, 2)}\n`,
      },
      {
        label: 'registry/v1/categories.json',
        filePath: paths.categoriesFile,
        content: `${JSON.stringify(expectedCategories, null, 2)}\n`,
      },
      {
        label: 'registry/v1/search-index.json',
        filePath: paths.searchIndexFile,
        content: `${JSON.stringify(expectedSearchIndex, null, 2)}\n`,
      },
      {
        label: 'registry/v1/compatibility.json',
        filePath: paths.compatibilityFile,
        content: `${JSON.stringify(expectedCompatibility, null, 2)}\n`,
      },
      {
        label: 'registry/v1/blueprints.json',
        filePath: paths.blueprintsFile,
        content: `${JSON.stringify(expectedBlueprints, null, 2)}\n`,
      },
      {
        label: 'registry/v1/graph.json',
        filePath: paths.graphFile,
        content: `${JSON.stringify(expectedGraph, null, 2)}\n`,
      },
      {
        label: 'registry/v1/revocations.json',
        filePath: paths.revocationsFile,
        content: `${JSON.stringify(expectedRevocations, null, 2)}\n`,
      },
      {
        label: 'registry/v1/snapshot.json',
        filePath: paths.snapshotFile,
        content: `${JSON.stringify(expectedSnapshot, null, 2)}\n`,
      },
      {
        label: '.well-known/kronregistry.json',
        filePath: paths.wellKnownFile,
        content: `${JSON.stringify(expectedDiscovery, null, 2)}\n`,
      },
      {
        label: 'llms.txt',
        filePath: paths.llmsTxtFile,
        content: expectedLlmsTxt.endsWith('\n') ? expectedLlmsTxt : `${expectedLlmsTxt}\n`,
      },
    ];

    for (const target of expectedFiles) {
      if (!(await fileExists(target.filePath))) {
        errors.push(`${target.label}: missing generated projection (run "npm run build")`);
      } else {
        const actual = normalizeNewlines(await readText(target.filePath));
        if (actual !== normalizeNewlines(target.content)) {
          errors.push(
            `${target.label}: out of sync with canonical catalog sources (run "npm run build")`,
          );
        }
      }
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    stats: {
      components: manifestRecords.length,
      blueprints: blueprintRecords.length,
      skills: skillFiles.length,
      categories: taxonomyIndex.categoryIds.size,
      capabilities: taxonomyIndex.capabilityIds.size,
    },
  };
}

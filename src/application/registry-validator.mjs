import { REGISTRY_METADATA, createRegistryPaths } from '../config/paths.mjs';
import {
  validateDependencyGraph,
  validateInterfacesAndFreshness,
  validateManifestPathParity,
  validateTaxonomyAlignment,
  validateTaxonomySemantics,
  validateVersioningAndDistribution,
} from '../domain/rules.mjs';
import { discoverManifestFiles, fileExists, readJson, readText } from '../io/json-store.mjs';
import { validateJsonSchema } from '../schema/validator.mjs';
import {
  generateCapabilitiesProjection,
  generateCategoriesProjection,
  generateCompatibilityProjection,
  generateDiscoveryDocument,
  generateIndexProjection,
  generateLlmsTxt,
  generateSearchIndexProjection,
} from './registry-builder.mjs';

function normalizeNewlines(text) {
  return text.replaceAll('\r\n', '\n');
}

export async function validateRegistry(rootDir, options = {}) {
  const {
    checkParity = true,
    referenceDate = new Date(),
    metadata = REGISTRY_METADATA,
  } = options;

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

  try {
    [
      componentSchema,
      taxonomySchema,
      indexSchema,
      discoverySchema,
      searchIndexSchema,
      compatibilitySchema,
    ] = await Promise.all([
      readJson(paths.componentSchema),
      readJson(paths.taxonomySchema),
      readJson(paths.indexSchema),
      readJson(paths.discoverySchema),
      readJson(paths.searchIndexSchema),
      readJson(paths.compatibilitySchema),
      readJson(paths.resolutionPlanSchema),
    ]);
  } catch (error) {
    return {
      ok: false,
      errors: [`Failed to load JSON Schemas: ${error.message}`],
      warnings,
      stats: { components: 0, capabilities: 0, categories: 0 },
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
      stats: { components: 0, capabilities: 0, categories: 0 },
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
        validateManifestPathParity(manifest, file.relativePath),
        validateTaxonomyAlignment(manifest, file.relativePath, taxonomyIndex),
        validateVersioningAndDistribution(manifest, file.relativePath),
        validateInterfacesAndFreshness(manifest, file.relativePath, { referenceDate }),
      ];

      for (const result of ruleResults) {
        errors.push(...result.errors);
        warnings.push(...result.warnings);
      }
    }
  }

  // 4. Cross-manifest dependency graph checks
  const graphResult = validateDependencyGraph(manifestRecords);
  errors.push(...graphResult.errors);
  warnings.push(...graphResult.warnings);

  // 5. Generated projections schema & byte-parity checks
  if (checkParity && errors.length === 0) {
    const expectedIndex = generateIndexProjection(manifestRecords, taxonomy, metadata);
    const expectedCapabilities = generateCapabilitiesProjection(manifestRecords, taxonomy, metadata);
    const expectedCategories = generateCategoriesProjection(manifestRecords, taxonomy, metadata);
    const expectedSearchIndex = generateSearchIndexProjection(manifestRecords, taxonomy, metadata);
    const expectedCompatibility = generateCompatibilityProjection(manifestRecords, metadata);
    const expectedDiscovery = generateDiscoveryDocument(metadata);
    const expectedLlmsTxt = generateLlmsTxt(expectedIndex, metadata);

    for (const err of validateJsonSchema(expectedIndex, indexSchema)) {
      errors.push(`registry/v1/index.json (generated) ${err}`);
    }
    for (const err of validateJsonSchema(expectedSearchIndex, searchIndexSchema)) {
      errors.push(`registry/v1/search-index.json (generated) ${err}`);
    }
    for (const err of validateJsonSchema(expectedCompatibility, compatibilitySchema)) {
      errors.push(`registry/v1/compatibility.json (generated) ${err}`);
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
      categories: taxonomyIndex.categoryIds.size,
      capabilities: taxonomyIndex.capabilityIds.size,
    },
  };
}

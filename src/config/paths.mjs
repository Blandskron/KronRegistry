import path from 'node:path';

export const REGISTRY_METADATA = Object.freeze({
  id: 'cl.blandskron/kronregistry',
  name: 'KronRegistry',
  description:
    'Open-source, provider-neutral, machine-readable registry of infrastructure components for developers and AI agents.',
  baseUrl: 'https://blandskron.github.io/KronRegistry/',
  repository: 'https://github.com/Blandskron/KronRegistry',
  maintainer: 'BLANDSKRON (https://blandskron.cl)',
  schemaVersion: '1.0.0',
});

export const DEFAULT_REGISTRY_POLICY = Object.freeze({
  officialNamespaces: new Map([
    [
      'cl.blandskron',
      Object.freeze({
        allowedRepoOwners: Object.freeze(['blandskron']),
        expectedDomain: 'blandskron.cl',
      }),
    ],
  ]),
  canonicalBaseUrl: REGISTRY_METADATA.baseUrl,
});

export function createRegistryPaths(rootDir) {
  const root = path.resolve(rootDir);
  return Object.freeze({
    root,
    schemasDir: path.join(root, 'schemas', 'v1'),
    componentSchema: path.join(root, 'schemas', 'v1', 'component.schema.json'),
    taxonomySchema: path.join(root, 'schemas', 'v1', 'taxonomy.schema.json'),
    indexSchema: path.join(root, 'schemas', 'v1', 'index.schema.json'),
    discoverySchema: path.join(root, 'schemas', 'v1', 'discovery.schema.json'),
    searchIndexSchema: path.join(root, 'schemas', 'v1', 'search-index.schema.json'),
    compatibilitySchema: path.join(root, 'schemas', 'v1', 'compatibility.schema.json'),
    resolutionPlanSchema: path.join(root, 'schemas', 'v1', 'resolution-plan.schema.json'),
    blueprintSchema: path.join(root, 'schemas', 'v1', 'blueprint.schema.json'),
    blueprintsSchema: path.join(root, 'schemas', 'v1', 'blueprints.schema.json'),
    federationSchema: path.join(root, 'schemas', 'v1', 'federation.schema.json'),
    capabilitiesSchema: path.join(root, 'schemas', 'v1', 'capabilities.schema.json'),
    categoriesSchema: path.join(root, 'schemas', 'v1', 'categories.schema.json'),
    graphSchema: path.join(root, 'schemas', 'v1', 'graph.schema.json'),
    lockfileSchema: path.join(root, 'schemas', 'v1', 'lockfile.schema.json'),
    snapshotSchema: path.join(root, 'schemas', 'v1', 'snapshot.schema.json'),
    revocationsSchema: path.join(root, 'schemas', 'v1', 'revocations.schema.json'),
    catalogDir: path.join(root, 'catalog', 'v1'),
    taxonomyFile: path.join(root, 'catalog', 'v1', 'taxonomy.json'),
    canonicalRevocationsFile: path.join(root, 'catalog', 'v1', 'revocations.json'),
    componentsDir: path.join(root, 'catalog', 'v1', 'components'),
    blueprintsDir: path.join(root, 'catalog', 'v1', 'blueprints'),
    registryDir: path.join(root, 'registry', 'v1'),
    indexFile: path.join(root, 'registry', 'v1', 'index.json'),
    capabilitiesFile: path.join(root, 'registry', 'v1', 'capabilities.json'),
    categoriesFile: path.join(root, 'registry', 'v1', 'categories.json'),
    searchIndexFile: path.join(root, 'registry', 'v1', 'search-index.json'),
    compatibilityFile: path.join(root, 'registry', 'v1', 'compatibility.json'),
    blueprintsFile: path.join(root, 'registry', 'v1', 'blueprints.json'),
    graphFile: path.join(root, 'registry', 'v1', 'graph.json'),
    snapshotFile: path.join(root, 'registry', 'v1', 'snapshot.json'),
    revocationsFile: path.join(root, 'registry', 'v1', 'revocations.json'),
    wellKnownFile: path.join(root, '.well-known', 'kronregistry.json'),
    llmsTxtFile: path.join(root, 'llms.txt'),
    skillsDir: path.join(root, 'skills'),
    mcpServerManifest: path.join(root, 'server.json'),
    federationExampleFile: path.join(root, 'examples', 'federation.example.json'),
    openApiFile: path.join(root, 'api', 'v1', 'openapi.json'),
    portalIndexFile: path.join(root, 'index.html'),
    portalDir: path.join(root, 'portal'),
  });
}

export function toPosixPath(filePath) {
  return filePath.split(path.sep).join('/');
}

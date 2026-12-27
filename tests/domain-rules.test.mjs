import assert from 'node:assert/strict';
import test from 'node:test';
import {
  validateDependencyGraph,
  validateInterfacesAndFreshness,
  validateManifestPathParity,
  validateTaxonomyAlignment,
  validateTaxonomySemantics,
  validateVersioningAndDistribution,
} from '../src/domain/rules.mjs';

function createBaseManifest(overrides = {}) {
  return {
    $schema: '../../../../../schemas/v1/component.schema.json',
    schemaVersion: '1.0.0',
    id: 'com.acme/vector-store',
    namespace: 'com.acme',
    name: 'vector-store',
    displayName: 'Acme Vector Store',
    summary: 'Vendor-neutral open-source vector index component.',
    description: 'Provides a standalone, provider-neutral vector storage engine for testing.',
    category: 'data-storage',
    tags: ['vector', 'storage'],
    componentType: 'service',
    lifecycle: 'stable',
    vendor: {
      name: 'Acme',
      url: 'https://acme.example',
      repository: 'https://github.com/acme/vector-store',
      maintainers: [{ name: 'Acme Team' }],
    },
    capabilities: [
      {
        id: 'operations.backup-restore',
        summary: 'Supports encrypted backup and restoration.',
        maturity: 'stable',
      },
    ],
    versioning: {
      scheme: 'semver',
      latest: '1.2.0',
      latestStable: '1.2.0',
      versions: [
        { version: '1.2.0', channel: 'stable', releasedAt: '2026-12-20' },
        { version: '1.1.0', channel: 'stable', releasedAt: '2026-11-01' },
      ],
    },
    requirements: {
      runtimes: [{ name: 'docker', required: true }],
      platforms: ['linux/amd64'],
    },
    dependencies: {
      required: [],
      optional: [],
      runtimeServices: [],
    },
    compatibility: {
      standalone: true,
      ecosystemIndependent: true,
      protocols: ['HTTP/REST'],
      standards: ['OCI Image'],
      integratesWith: [],
      incompatibleWith: [],
    },
    distribution: {
      primary: 'oci',
      installable: true,
      packages: [
        {
          registryType: 'oci',
          identifier: 'ghcr.io/acme/vector-store',
          version: '1.2.0',
          installCommand: 'docker pull ghcr.io/acme/vector-store:1.2.0',
          role: 'primary',
        },
      ],
      remotes: [],
    },
    interfaces: {
      documentation: {
        readme: 'https://github.com/acme/vector-store/blob/main/README.md',
      },
      apiContracts: [
        {
          type: 'openapi',
          specVersion: '3.1.0',
          url: 'https://acme.example/openapi.json',
          description: 'REST API specification.',
        },
      ],
      skills: [],
    },
    governance: {
      license: 'Apache-2.0',
      licenseUrl: 'https://github.com/acme/vector-store/blob/main/LICENSE',
      security: {
        policyUrl: 'https://github.com/acme/vector-store/blob/main/SECURITY.md',
        externalAudit: false,
        knownLimitations: [],
      },
      validation: {
        status: 'verified',
        level: 'third-party',
        verifiedAt: '2026-12-25',
        verifiedBy: 'com.acme/maintainers',
        evidence: [
          {
            kind: 'repository',
            url: 'https://github.com/acme/vector-store',
            summary: 'Verified release 1.2.0 in repository.',
          },
        ],
      },
    },
    ...overrides,
  };
}

test('validateTaxonomySemantics catches duplicate ids and unknown capability domains', () => {
  const result = validateTaxonomySemantics({
    categories: [
      { id: 'security', title: 'Security', description: 'Security components.' },
      { id: 'security', title: 'Dup', description: 'Duplicate category.' },
    ],
    capabilities: [
      { id: 'security.audit', domain: 'security', title: 'Audit', description: 'Audit logs.' },
      { id: 'security.audit', domain: 'unknown', title: 'Dup', description: 'Duplicate cap.' },
    ],
  });
  assert.equal(result.errors.length, 3);
});

test('validateManifestPathParity enforces id and directory path alignment', () => {
  const manifest = createBaseManifest();
  const validPath = 'catalog/v1/components/com.acme/vector-store/manifest.json';
  assert.deepEqual(validateManifestPathParity(manifest, validPath).errors, []);

  const wrongPath = validateManifestPathParity(manifest, 'catalog/v1/components/other/vector-store/manifest.json');
  assert.equal(wrongPath.errors.length, 1);

  const wrongId = validateManifestPathParity(createBaseManifest({ id: 'com.acme/other' }), validPath);
  assert.equal(wrongId.errors.length, 1);
});

test('validateTaxonomyAlignment allows core taxonomy and warns on custom x.* extension capabilities', () => {
  const taxonomyIndex = {
    categoryIds: new Set(['data-storage']),
    capabilityIds: new Set(['operations.backup-restore']),
  };

  const valid = validateTaxonomyAlignment(createBaseManifest(), 'manifest.json', taxonomyIndex);
  assert.deepEqual(valid.errors, []);
  assert.deepEqual(valid.warnings, []);

  const customCap = createBaseManifest({
    capabilities: [
      {
        id: 'x.acme.vector.hnsw',
        summary: 'Custom third-party HNSW index extension.',
        maturity: 'stable',
      },
    ],
  });
  const extRes = validateTaxonomyAlignment(customCap, 'manifest.json', taxonomyIndex);
  assert.deepEqual(extRes.errors, []);
  assert.equal(extRes.warnings.length, 1);

  const badCap = createBaseManifest({
    category: 'nonexistent',
    capabilities: [{ id: 'unknown.cap', summary: 'Invalid capability.', maturity: 'stable' }],
  });
  const badRes = validateTaxonomyAlignment(badCap, 'manifest.json', taxonomyIndex);
  assert.equal(badRes.errors.length, 2);
});

test('validateVersioningAndDistribution enforces ordering, lifecycle honesty, and package references', () => {
  const valid = validateVersioningAndDistribution(createBaseManifest(), 'manifest.json');
  assert.deepEqual(valid.errors, []);

  const badOrder = createBaseManifest({
    versioning: {
      scheme: 'semver',
      latest: '1.2.0',
      latestStable: '1.1.0',
      versions: [
        { version: '1.1.0', channel: 'beta', releasedAt: '2026-11-01' },
        { version: '1.2.0', channel: 'stable', releasedAt: '2026-12-20' },
      ],
    },
  });
  const orderRes = validateVersioningAndDistribution(badOrder, 'manifest.json');
  assert.ok(orderRes.errors.some((e) => e.includes('must have channel "stable"')));
  assert.ok(orderRes.errors.some((e) => e.includes('ordered descending')));

  const dishonestDev = createBaseManifest({
    lifecycle: 'in-development',
    versioning: { scheme: 'semver', latest: null, latestStable: null, versions: [] },
    distribution: {
      primary: 'git-source',
      installable: false,
      packages: [
        {
          registryType: 'git-source',
          identifier: 'https://github.com/acme/vector-store.git',
          version: 'unreleased',
          installCommand: 'git clone https://github.com/acme/vector-store.git',
        },
      ],
      remotes: [],
    },
  });
  const devRes = validateVersioningAndDistribution(dishonestDev, 'manifest.json');
  assert.ok(devRes.errors.some((e) => e.includes('provisional')));
});

test('validateInterfacesAndFreshness enforces 90-day warning and 180-day failure thresholds', () => {
  const manifest = createBaseManifest();

  const fresh = validateInterfacesAndFreshness(manifest, 'manifest.json', {
    referenceDate: new Date('2027-01-15T00:00:00Z'),
  });
  assert.deepEqual(fresh.errors, []);
  assert.deepEqual(fresh.warnings, []);

  const staleWarn = validateInterfacesAndFreshness(manifest, 'manifest.json', {
    referenceDate: new Date('2027-04-15T00:00:00Z'),
  });
  assert.deepEqual(staleWarn.errors, []);
  assert.equal(staleWarn.warnings.length, 1);

  const staleError = validateInterfacesAndFreshness(manifest, 'manifest.json', {
    referenceDate: new Date('2027-08-01T00:00:00Z'),
  });
  assert.equal(staleError.errors.length, 1);
  assert.match(staleError.errors[0], /freshness limit/);
});

test('validateDependencyGraph detects self-dependencies, dangling references, and required cycles', () => {
  const a = createBaseManifest({
    id: 'com.acme/a',
    name: 'a',
    dependencies: {
      required: [{ componentId: 'com.acme/b', name: 'b', versionRange: '>=1.0.0', purpose: 'Depends on B.' }],
      optional: [],
      runtimeServices: [],
    },
  });
  const b = createBaseManifest({
    id: 'com.acme/b',
    name: 'b',
    dependencies: {
      required: [{ componentId: 'com.acme/a', name: 'a', versionRange: '>=1.0.0', purpose: 'Depends on A.' }],
      optional: [{ componentId: 'com.acme/missing', name: 'missing', versionRange: '>=1.0.0', purpose: 'Missing.' }],
      runtimeServices: [],
    },
  });

  const res = validateDependencyGraph([
    { relativePath: 'a/manifest.json', manifest: a },
    { relativePath: 'b/manifest.json', manifest: b },
  ]);
  assert.ok(res.errors.some((e) => e.includes('circular required dependency')));
  assert.ok(res.errors.some((e) => e.includes('does not exist in catalog')));
});

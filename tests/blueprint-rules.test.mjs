import assert from 'node:assert/strict';
import test from 'node:test';
import {
  validateBlueprintBindings,
  validateBlueprintFreshness,
  validateBlueprintPathParity,
  validateBlueprintTaxonomyAndSlots,
} from '../src/domain/blueprint-rules.mjs';

function createBlueprint(overrides = {}) {
  return {
    $schema: '../../../../../schemas/v1/blueprint.schema.json',
    schemaVersion: '1.0.0',
    id: 'org.example/secure-api',
    namespace: 'org.example',
    name: 'secure-api',
    displayName: 'Secure API Stack',
    summary: 'Reference blueprint combining OIDC identity with a capability backend.',
    description: 'Provider-neutral reference blueprint for testing blueprint validation rules.',
    version: '1.0.0',
    maturity: 'stable',
    architecturePattern: 'secure-api',
    tags: ['oidc', 'api'],
    useCases: ['Authenticated backend APIs.'],
    slots: [
      {
        id: 'identity',
        title: 'Identity Provider',
        description: 'Provides OIDC authentication tokens.',
        required: true,
        requiredCapabilities: ['identity.oidc.provider'],
        acceptedComponentTypes: ['service'],
        defaultBinding: {
          componentId: 'org.example/oidc-svc',
          versionRange: '>=1.0.0,<2.0.0',
        },
      },
    ],
    wiring: [],
    securityPrerequisites: ['Always terminate TLS in production environments.'],
    deploymentNotes: {
      targetEnvironments: ['docker'],
      quickstartSteps: ['Deploy the identity provider service.'],
    },
    governance: {
      license: 'Apache-2.0',
      maintainers: [{ name: 'Example Team' }],
      validation: {
        status: 'verified',
        verifiedAt: '2026-12-27',
        verifiedBy: 'org.example/reviewers',
        evidence: [
          {
            kind: 'repository',
            url: 'https://github.com/example/secure-api',
            summary: 'Verified blueprint integration tests.',
          },
        ],
      },
    },
    ...overrides,
  };
}

function createManifestMap(entries) {
  return new Map(entries.map((manifest) => [manifest.id, { manifest }]));
}

test('validateBlueprintPathParity validates id, directory path, and $schema pointer', () => {
  const bp = createBlueprint();
  const validPath = 'catalog/v1/blueprints/org.example/secure-api/blueprint.json';
  assert.deepEqual(validateBlueprintPathParity(bp, validPath).errors, []);

  assert.equal(validateBlueprintPathParity(bp, 'catalog/v1/blueprints/wrong/secure-api/blueprint.json').errors.length, 1);
  assert.equal(validateBlueprintPathParity(createBlueprint({ id: 'org.example/other' }), validPath).errors.length, 1);
  assert.equal(validateBlueprintPathParity(createBlueprint({ $schema: '../bad.json' }), validPath).errors.length, 1);
});

test('validateBlueprintTaxonomyAndSlots rejects duplicate slots, unknown capabilities, and broken wiring', () => {
  const taxonomyIndex = { capabilityIds: new Set(['identity.oidc.provider']) };

  const bad = createBlueprint({
    slots: [
      {
        id: 'identity',
        title: 'A',
        description: 'Slot A description.',
        required: false,
        requiredCapabilities: ['unknown.capability'],
        defaultBinding: { componentId: 'org.example/oidc-svc', versionRange: '^1.0.0' },
      },
      {
        id: 'identity',
        title: 'B',
        description: 'Duplicate slot.',
        required: false,
        requiredCapabilities: ['x.example.custom-cap'],
        defaultBinding: { componentId: 'org.example/oidc-svc', versionRange: '^1.0.0' },
      },
    ],
    wiring: [
      { fromSlot: 'identity', toSlot: 'identity', protocol: 'HTTP', description: 'Self loop edge.', verified: false },
      { fromSlot: 'identity', toSlot: 'missing', protocol: 'HTTP', description: 'Dangling edge.', verified: false },
    ],
  });

  const res = validateBlueprintTaxonomyAndSlots(bad, 'bp.json', taxonomyIndex);
  assert.ok(res.errors.some((e) => e.includes('duplicate slot id')));
  assert.ok(res.errors.some((e) => e.includes('unregistered capability')));
  assert.ok(res.errors.some((e) => e.includes('at least one required slot')));
  assert.ok(res.errors.some((e) => e.includes('to itself')));
  assert.ok(res.errors.some((e) => e.includes('unknown toSlot')));
  assert.equal(res.warnings.length, 1);
});

test('validateBlueprintBindings enforces capabilities, componentType, installability, and stable honesty', () => {
  const stableOidc = {
    id: 'org.example/oidc-svc',
    componentType: 'service',
    lifecycle: 'stable',
    capabilities: [{ id: 'identity.oidc.provider' }],
    distribution: { installable: true },
  };
  const betaMissingCap = {
    id: 'org.example/beta-lib',
    componentType: 'library',
    lifecycle: 'beta',
    capabilities: [{ id: 'ui.design-tokens' }],
    distribution: { installable: true },
  };
  const devComp = {
    id: 'org.example/unreleased',
    componentType: 'service',
    lifecycle: 'in-development',
    capabilities: [{ id: 'identity.oidc.provider' }],
    distribution: { installable: false },
  };

  const map = createManifestMap([stableOidc, betaMissingCap, devComp]);
  assert.deepEqual(validateBlueprintBindings(createBlueprint(), 'bp.json', map).errors, []);

  const mismatched = createBlueprint({
    slots: [
      {
        id: 'identity',
        title: 'Identity',
        description: 'Identity slot.',
        required: true,
        requiredCapabilities: ['identity.oidc.provider'],
        acceptedComponentTypes: ['service'],
        defaultBinding: { componentId: 'org.example/beta-lib', versionRange: 'invalid-range' },
      },
    ],
  });
  const res1 = validateBlueprintBindings(mismatched, 'bp.json', map);
  assert.ok(res1.errors.some((e) => e.includes('invalid SemVer versionRange')));
  assert.ok(res1.errors.some((e) => e.includes('does not satisfy required capability')));
  assert.ok(res1.errors.some((e) => e.includes('componentType')));
  assert.ok(res1.errors.some((e) => e.includes('stable blueprint cannot bind required slot')));

  const devBound = createBlueprint({
    maturity: 'beta',
    slots: [
      {
        id: 'identity',
        title: 'Identity',
        description: 'Identity slot.',
        required: true,
        requiredCapabilities: ['identity.oidc.provider'],
        defaultBinding: { componentId: 'org.example/unreleased', versionRange: '^1.0.0' },
      },
    ],
  });
  const res2 = validateBlueprintBindings(devBound, 'bp.json', map);
  assert.ok(res2.errors.some((e) => e.includes('non-installable component')));
});

test('validateBlueprintFreshness enforces 90-day warning and 180-day failure limits', () => {
  const bp = createBlueprint();
  assert.deepEqual(
    validateBlueprintFreshness(bp, 'bp.json', { referenceDate: new Date('2027-01-15T00:00:00Z') }).errors,
    [],
  );
  assert.equal(
    validateBlueprintFreshness(bp, 'bp.json', { referenceDate: new Date('2027-04-20T00:00:00Z') }).warnings.length,
    1,
  );
  assert.equal(
    validateBlueprintFreshness(bp, 'bp.json', { referenceDate: new Date('2027-08-01T00:00:00Z') }).errors.length,
    1,
  );
});

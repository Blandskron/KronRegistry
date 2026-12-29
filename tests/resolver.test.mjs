import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import {
  parseComponentRequest,
  resolveComponentStack,
  resolveRegistryStack,
} from '../src/application/resolver.mjs';
import { readJson } from '../src/io/json-store.mjs';
import { validateJsonSchema } from '../src/schema/validator.mjs';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

function makeFixtureRecord(id, overrides = {}) {
  const [namespace, name] = id.split('/');
  const versions = overrides.versions ?? [{ version: '1.0.0', channel: 'stable', releasedAt: '2026-12-20' }];
  const manifest = {
    id,
    namespace,
    name,
    displayName: overrides.displayName ?? name,
    lifecycle: overrides.lifecycle ?? 'stable',
    versioning: {
      scheme: 'semver',
      latest: versions.length > 0 ? versions[0].version : null,
      latestStable: versions.find((v) => v.channel === 'stable')?.version ?? null,
      versions,
    },
    requirements: {
      runtimes: overrides.runtimes ?? [{ name: 'docker', required: true }],
      platforms: overrides.platforms ?? ['linux/amd64', 'linux/arm64'],
    },
    dependencies: {
      required: overrides.required ?? [],
      optional: overrides.optional ?? [],
      runtimeServices: overrides.runtimeServices ?? [],
    },
    compatibility: {
      standalone: overrides.standalone ?? true,
      ecosystemIndependent: true,
      protocols: [],
      standards: [],
      integratesWith: overrides.integratesWith ?? [],
      incompatibleWith: overrides.incompatibleWith ?? [],
    },
    distribution: {
      primary: 'oci',
      installable: overrides.installable ?? true,
      packages: [
        {
          registryType: 'oci',
          identifier: `ghcr.io/${id}`,
          version: versions.length > 0 ? versions[0].version : 'unreleased',
          installCommand: `docker pull ghcr.io/${id}`,
          role: 'primary',
        },
      ],
      remotes: [],
    },
    governance: {
      security: {
        externalAudit: overrides.externalAudit ?? true,
      },
    },
  };
  return {
    relativePath: `catalog/v1/components/${namespace}/${name}/manifest.json`,
    manifest,
  };
}

test('parseComponentRequest handles bare IDs and pinned SemVer constraints', () => {
  assert.deepEqual(parseComponentRequest('cl.blandskron/kroniam'), {
    id: 'cl.blandskron/kroniam',
    constraint: null,
  });
  assert.deepEqual(parseComponentRequest('cl.blandskron/agnara@>=1.0.4,<1.1'), {
    id: 'cl.blandskron/agnara',
    constraint: '>=1.0.4,<1.1',
  });
});

test('resolves transitive diamond dependencies in topological order and detects version conflicts', async () => {
  const resolutionSchema = await readJson(
    path.join(repoRoot, 'schemas', 'v1', 'resolution-plan.schema.json'),
  );

  const shared = makeFixtureRecord('org.example/core', {
    versions: [
      { version: '2.0.0', channel: 'stable', releasedAt: '2026-12-20' },
      { version: '1.5.0', channel: 'stable', releasedAt: '2026-11-20' },
      { version: '1.1.0', channel: 'stable', releasedAt: '2026-10-20' },
    ],
  });
  const midA = makeFixtureRecord('org.example/service-a', {
    required: [{ componentId: 'org.example/core', name: 'core', versionRange: '>=1.0.0,<2.0.0', purpose: 'Core runtime.' }],
  });
  const midB = makeFixtureRecord('org.example/service-b', {
    required: [{ componentId: 'org.example/core', name: 'core', versionRange: '>=1.4.0,<2.0.0', purpose: 'Core runtime.' }],
  });
  const app = makeFixtureRecord('org.example/app', {
    required: [
      { componentId: 'org.example/service-a', name: 'service-a', versionRange: '^1.0.0', purpose: 'Service A.' },
      { componentId: 'org.example/service-b', name: 'service-b', versionRange: '^1.0.0', purpose: 'Service B.' },
    ],
  });

  const plan = resolveComponentStack([shared, midA, midB, app], ['org.example/app']);
  assert.equal(plan.ok, true, JSON.stringify(plan.conflicts));
  assert.deepEqual(validateJsonSchema(plan, resolutionSchema), []);

  const ids = plan.installOrder.map((item) => item.id);
  assert.equal(ids[0], 'org.example/core');
  assert.equal(ids[ids.length - 1], 'org.example/app');
  assert.equal(plan.installOrder[0].resolvedVersion, '1.5.0');

  // Conflicting diamond constraint
  const incompatibleCaller = makeFixtureRecord('org.example/legacy', {
    required: [{ componentId: 'org.example/core', name: 'core', versionRange: '<1.2.0', purpose: 'Legacy core.' }],
  });
  const conflictPlan = resolveComponentStack(
    [shared, midB, incompatibleCaller],
    ['org.example/service-b', 'org.example/legacy'],
  );
  assert.equal(conflictPlan.ok, false);
  assert.ok(conflictPlan.conflicts.some((c) => c.code === 'VERSION_CONFLICT'));
  assert.deepEqual(validateJsonSchema(conflictPlan, resolutionSchema), []);
});

test('detects explicit incompatibilities, platform mismatches, cycles, and unknown components', () => {
  const amdOnly = makeFixtureRecord('org.example/amd', {
    platforms: ['linux/amd64'],
    incompatibleWith: [
      { componentId: 'org.example/arm', target: 'arm', reason: 'Mutually exclusive gateways.' },
    ],
  });
  const armOnly = makeFixtureRecord('org.example/arm', {
    platforms: ['linux/arm64'],
  });

  const badPlan = resolveComponentStack([amdOnly, armOnly], ['org.example/amd', 'org.example/arm', 'org.example/missing']);
  assert.equal(badPlan.ok, false);
  const codes = new Set(badPlan.conflicts.map((c) => c.code));
  assert.ok(codes.has('EXPLICIT_INCOMPATIBILITY'));
  assert.ok(codes.has('PLATFORM_MISMATCH'));
  assert.ok(codes.has('UNKNOWN_COMPONENT'));

  // Cycle detection
  const cycA = makeFixtureRecord('org.example/a', {
    required: [{ componentId: 'org.example/b', name: 'b', versionRange: '^1.0.0', purpose: 'Cycle.' }],
  });
  const cycB = makeFixtureRecord('org.example/b', {
    required: [{ componentId: 'org.example/a', name: 'a', versionRange: '^1.0.0', purpose: 'Cycle.' }],
  });
  const cyclePlan = resolveComponentStack([cycA, cycB], ['org.example/a']);
  assert.equal(cyclePlan.ok, false);
  assert.ok(cyclePlan.conflicts.some((c) => c.code === 'DEPENDENCY_CYCLE'));
});

test('resolves real catalog stacks (KronMCP -> Agnara and KronRAG + optional KronIAM) conforming to resolution schema', async () => {
  const resolutionSchema = await readJson(
    path.join(repoRoot, 'schemas', 'v1', 'resolution-plan.schema.json'),
  );

  // 1. KronMCP pulls in Agnara 1.0.4 before KronMCP and warns about in-development status
  const mcpPlan = await resolveRegistryStack(repoRoot, ['cl.blandskron/kronmcp']);
  assert.deepEqual(validateJsonSchema(mcpPlan, resolutionSchema), []);
  assert.equal(mcpPlan.ok, true);
  assert.deepEqual(
    mcpPlan.installOrder.map((i) => i.id),
    ['cl.blandskron/agnara', 'cl.blandskron/kronmcp'],
  );
  assert.equal(mcpPlan.installOrder[0].resolvedVersion, '1.0.4');
  assert.equal(mcpPlan.installOrder[1].resolvedVersion, null);
  assert.ok(mcpPlan.warnings.some((w) => w.code === 'NOT_INSTALLABLE'));

  // Strict installable mode turns unreleased KronMCP into a hard conflict
  const strictMcpPlan = await resolveRegistryStack(repoRoot, ['cl.blandskron/kronmcp'], {
    strictInstallable: true,
  });
  assert.equal(strictMcpPlan.ok, false);
  assert.ok(strictMcpPlan.conflicts.some((c) => c.code === 'NOT_INSTALLABLE'));

  // 2. KronRAG suggests KronIAM when includeOptional=false, and includes KronIAM 1.1.0 when includeOptional=true
  const ragDefault = await resolveRegistryStack(repoRoot, ['cl.blandskron/kronrag']);
  assert.equal(ragDefault.ok, true);
  assert.equal(ragDefault.installOrder.length, 1);
  assert.ok(
    ragDefault.optionalSuggestions.some(
      (s) => s.componentId === 'cl.blandskron/kroniam' && s.verified === true,
    ),
  );

  const ragWithOptional = await resolveRegistryStack(repoRoot, ['cl.blandskron/kronrag'], {
    includeOptional: true,
    strictInstallable: true,
  });
  assert.deepEqual(validateJsonSchema(ragWithOptional, resolutionSchema), []);
  assert.equal(ragWithOptional.ok, true);
  assert.deepEqual(
    ragWithOptional.installOrder.map((i) => [i.id, i.resolvedVersion]),
    [
      ['cl.blandskron/kroniam', '1.1.0'],
      ['cl.blandskron/kronrag', '0.3.0'],
    ],
  );
  assert.deepEqual(ragWithOptional.platformCompatibility.commonContainerPlatforms, [
    'linux/amd64',
    'linux/arm64',
  ]);
  assert.ok(
    ragWithOptional.runtimeServices.some((s) => s.name === 'PostgreSQL with pgvector' && s.required),
  );
  const kroniamLatestItem = ragWithOptional.installOrder.find((i) => i.id === 'cl.blandskron/kroniam');
  assert.match(kroniamLatestItem.digest, /^sha256:[a-f0-9]{64}$/);
  assert.equal(
    ragWithOptional.warnings.some((w) => w.code === 'VERSION_COMMAND_SYNTHESIZED'),
    false,
  );

  // 3. Resolving historical version (<1.1.0) rewrites installCommand, clears digest, and emits explicit warning
  const historicalPlan = await resolveRegistryStack(repoRoot, ['cl.blandskron/kroniam@<1.1.0']);
  assert.deepEqual(validateJsonSchema(historicalPlan, resolutionSchema), []);
  assert.equal(historicalPlan.ok, true);
  assert.equal(historicalPlan.installOrder[0].resolvedVersion, '1.0.1');
  assert.equal(historicalPlan.installOrder[0].installCommand, 'docker pull blandskron/kroniam:1.0.1');
  assert.equal(historicalPlan.installOrder[0].digest, null);
  assert.ok(historicalPlan.warnings.some((w) => w.code === 'VERSION_COMMAND_SYNTHESIZED'));
});

test('resolve CLI outputs valid JSON and exits non-zero on conflicts', async () => {
  const { stdout } = await execFileAsync(
    process.execPath,
    [path.join(repoRoot, 'scripts', 'resolve.mjs'), 'cl.blandskron/kronrag', '--include-optional', '--json'],
    { cwd: repoRoot },
  );
  const parsed = JSON.parse(stdout);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.installOrder.length, 2);

  await assert.rejects(
    execFileAsync(
      process.execPath,
      [path.join(repoRoot, 'scripts', 'resolve.mjs'), 'cl.blandskron/kronmcp', '--strict-installable', '--json'],
      { cwd: repoRoot },
    ),
    (error) => {
      const conflictReport = JSON.parse(error.stdout);
      assert.equal(conflictReport.ok, false);
      assert.ok(conflictReport.conflicts.some((c) => c.code === 'NOT_INSTALLABLE'));
      return true;
    },
  );
});

test('PubGrub-lite version-scoped dependency backtracking selects compatible older release when latest conflicts', () => {
  const lib = makeFixtureRecord('org.example/lib', {
    versions: [
      { version: '2.0.0', channel: 'stable' },
      { version: '1.2.0', channel: 'stable' },
    ],
  });
  const app = makeFixtureRecord('org.example/app', {
    versions: [
      {
        version: '2.0.0',
        channel: 'stable',
        dependencies: [{ componentId: 'org.example/lib', versionRange: '^2.0.0' }],
      },
      {
        version: '1.0.0',
        channel: 'stable',
        dependencies: [{ componentId: 'org.example/lib', versionRange: '^1.0.0' }],
      },
    ],
    required: [{ componentId: 'org.example/lib', name: 'lib', versionRange: '>=1.0.0', purpose: 'Core lib' }],
  });

  // Pinning lib@^1.0.0 forces backtracking from app@2.0.0 down to app@1.0.0
  const plan = resolveComponentStack([lib, app], ['org.example/app', 'org.example/lib@^1.0.0']);
  assert.equal(plan.ok, true, JSON.stringify(plan.conflicts));
  const appEntry = plan.installOrder.find((i) => i.id === 'org.example/app');
  const libEntry = plan.installOrder.find((i) => i.id === 'org.example/lib');
  assert.equal(appEntry.resolvedVersion, '1.0.0');
  assert.equal(libEntry.resolvedVersion, '1.2.0');
});

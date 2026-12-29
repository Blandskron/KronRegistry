import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { evaluateBlueprint, resolveRegistryBlueprint } from '../src/application/blueprint-resolver.mjs';
import { loadCanonicalCatalog } from '../src/application/registry-builder.mjs';
import { readJson } from '../src/io/json-store.mjs';
import { validateJsonSchema } from '../src/schema/validator.mjs';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

test('every canonical catalog blueprint resolves conflict-free through the Cycle 3 resolver', async () => {
  const { manifestRecords, blueprintRecords } = await loadCanonicalCatalog(repoRoot);
  const resolutionSchema = await readJson(
    path.join(repoRoot, 'schemas', 'v1', 'resolution-plan.schema.json'),
  );

  assert.ok(blueprintRecords.length >= 2, 'Expected at least 2 Cycle 4 blueprints');

  for (const bpRecord of blueprintRecords) {
    for (const includeOptional of [false, true]) {
      const result = evaluateBlueprint(bpRecord, manifestRecords, {
        includeOptional,
        strictInstallable: true,
      });
      assert.equal(
        result.ok,
        true,
        `Blueprint ${bpRecord.blueprint.id} (includeOptional=${includeOptional}) failed: ${JSON.stringify(result.conflicts)}`,
      );
      assert.deepEqual(validateJsonSchema(result.resolution, resolutionSchema), []);
    }
  }
});

test('swapping a Kron component in a blueprint slot for a conforming third-party component validates and resolves cleanly', async () => {
  const { manifestRecords, blueprintRecords } = await loadCanonicalCatalog(repoRoot);
  const ragBp = blueprintRecords.find(
    (entry) => entry.blueprint.id === 'cl.blandskron/authenticated-rag-service',
  );
  assert.ok(ragBp);

  // Synthetic third-party OIDC provider (zero Kron references) fulfilling every identity-provider capability
  const thirdPartyOidc = {
    relativePath: 'catalog/v1/components/org.example/open-oidc/manifest.json',
    manifest: {
      id: 'org.example/open-oidc',
      namespace: 'org.example',
      name: 'open-oidc',
      displayName: 'OpenOIDC',
      componentType: 'service',
      lifecycle: 'stable',
      capabilities: [
        { id: 'identity.oidc.provider', summary: 'OIDC 1.0 provider.', maturity: 'stable' },
        { id: 'identity.oauth2.authorization', summary: 'OAuth 2.0 server.', maturity: 'stable' },
        { id: 'identity.rbac.multi-tenant', summary: 'Multi-tenant RBAC.', maturity: 'stable' },
      ],
      versioning: {
        scheme: 'semver',
        latest: '2.1.0',
        latestStable: '2.1.0',
        versions: [{ version: '2.1.0', channel: 'stable', releasedAt: '2026-12-15' }],
      },
      requirements: {
        runtimes: [{ name: 'docker', required: true }],
        platforms: ['linux/amd64', 'linux/arm64'],
      },
      dependencies: { required: [], optional: [], runtimeServices: [] },
      compatibility: {
        standalone: true,
        ecosystemIndependent: true,
        protocols: ['OpenID Connect 1.0', 'OAuth 2.0'],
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
            identifier: 'ghcr.io/example/open-oidc',
            version: '2.1.0',
            installCommand: 'docker pull ghcr.io/example/open-oidc:2.1.0',
            role: 'primary',
          },
        ],
        remotes: [],
      },
      governance: {
        security: { externalAudit: true },
      },
    },
  };

  const swapped = evaluateBlueprint(ragBp, [...manifestRecords, thirdPartyOidc], {
    strictInstallable: true,
    slotOverrides: {
      'identity-provider': 'org.example/open-oidc@^2.0.0',
    },
  });

  assert.equal(swapped.ok, true, JSON.stringify(swapped.conflicts));
  const idSlot = swapped.slotBindings.find((s) => s.slotId === 'identity-provider');
  assert.equal(idSlot.source, 'override');
  assert.equal(idSlot.componentId, 'org.example/open-oidc');
  assert.equal(idSlot.satisfied, true);
  assert.deepEqual(
    swapped.resolution.installOrder.map((i) => [i.id, i.resolvedVersion]),
    [
      ['cl.blandskron/kronrag', '0.3.0'],
      ['org.example/open-oidc', '2.1.0'],
    ],
  );
  assert.deepEqual(swapped.resolution.platformCompatibility.commonContainerPlatforms, [
    'linux/amd64',
    'linux/arm64',
  ]);
});

test('swapping KronIAM for real catalog third-party org.keycloak/keycloak in authenticated-rag-service resolves cleanly', async () => {
  const swapped = await resolveRegistryBlueprint(repoRoot, 'cl.blandskron/authenticated-rag-service', {
    strictInstallable: true,
    slotOverrides: {
      'identity-provider': 'org.keycloak/keycloak@>=26.0.0',
    },
  });

  assert.equal(swapped.ok, true, JSON.stringify(swapped.conflicts));
  const idSlot = swapped.slotBindings.find((s) => s.slotId === 'identity-provider');
  assert.equal(idSlot.source, 'override');
  assert.equal(idSlot.componentId, 'org.keycloak/keycloak');
  assert.equal(idSlot.satisfied, true);
  assert.deepEqual(
    swapped.resolution.installOrder.map((i) => [i.id, i.resolvedVersion]),
    [
      ['cl.blandskron/kronrag', '0.3.0'],
      ['org.keycloak/keycloak', '26.8.4'],
    ],
  );
  assert.deepEqual(swapped.resolution.platformCompatibility.commonContainerPlatforms, [
    'linux/amd64',
    'linux/arm64',
  ]);

  // Also verify third-party local-ai-rag-stack (all slots including optional Valkey)
  const localAi = await resolveRegistryBlueprint(repoRoot, 'cl.blandskron/local-ai-rag-stack', {
    includeOptional: true,
    strictInstallable: true,
  });
  assert.equal(localAi.ok, true, JSON.stringify(localAi.conflicts));
  assert.deepEqual(
    localAi.resolution.installOrder.map((i) => i.id).sort(),
    ['com.ollama/ollama', 'io.valkey/valkey', 'tech.qdrant/qdrant'],
  );

  // Swap all 3 slots in local-ai-rag-stack: Ollama -> vLLM, Qdrant -> Milvus, Valkey -> NATS
  const localAiFullSwap = await resolveRegistryBlueprint(repoRoot, 'cl.blandskron/local-ai-rag-stack', {
    includeOptional: true,
    strictInstallable: true,
    slotOverrides: {
      'local-inference': 'ai.vllm/vllm@>=0.35.0',
      'vector-store': 'io.milvus/milvus@>=3.0.0',
      'response-cache': 'io.nats/nats-server@>=2.14.0',
    },
  });
  assert.equal(localAiFullSwap.ok, true, JSON.stringify(localAiFullSwap.conflicts));
  // Valkey -> NATS surfaces WIRING_PROTOCOL_MISMATCH warning by default (RESP3 not declared by NATS)
  assert.ok(
    localAiFullSwap.warnings.some((w) => w.code === 'WIRING_PROTOCOL_MISMATCH'),
    'Expected WIRING_PROTOCOL_MISMATCH warning when swapping Valkey for NATS on RESP3 edge',
  );
  // Under strictWiring=true, protocol mismatch becomes a hard conflict
  const localAiStrictWiring = await resolveRegistryBlueprint(repoRoot, 'cl.blandskron/local-ai-rag-stack', {
    includeOptional: true,
    strictInstallable: true,
    strictWiring: true,
    includeLockfile: true,
    slotOverrides: {
      'response-cache': 'io.nats/nats-server@>=2.14.0',
    },
  });
  assert.equal(localAiStrictWiring.ok, false);
  assert.ok(localAiStrictWiring.conflicts.some((c) => c.code === 'WIRING_PROTOCOL_MISMATCH'));
  assert.match(localAiStrictWiring.lockfile.integrity, /^sha256:[a-f0-9]{64}$/);
  assert.ok(
    localAiStrictWiring.slotBindings[0].compatibleSubstitutes.length >= 2,
    'Expected automatic discovery of compatibleSubstitutes per slot',
  );
  assert.deepEqual(
    localAiFullSwap.resolution.installOrder.map((i) => i.id).sort(),
    ['ai.vllm/vllm', 'io.milvus/milvus', 'io.nats/nats-server'],
  );
  assert.deepEqual(localAiFullSwap.resolution.platformCompatibility.commonContainerPlatforms, [
    'linux/amd64',
    'linux/arm64',
  ]);

  // Verify authenticated-web-application swapping KronIAM -> Keycloak + optional Valkey & KDS
  const webApp = await resolveRegistryBlueprint(repoRoot, 'cl.blandskron/authenticated-web-application', {
    includeOptional: true,
    strictInstallable: true,
    slotOverrides: {
      'identity-provider': 'org.keycloak/keycloak',
    },
  });
  assert.equal(webApp.ok, true, JSON.stringify(webApp.conflicts));
  assert.deepEqual(
    webApp.resolution.installOrder.map((i) => i.id).sort(),
    [
      'cl.blandskron/agnara',
      'cl.blandskron/krondesignsystem',
      'io.valkey/valkey',
      'org.keycloak/keycloak',
    ],
  );

  // Verify governed-observable-service with optional OpenBao & Keycloak substitution
  const governed = await resolveRegistryBlueprint(
    repoRoot,
    'cl.blandskron/governed-observable-service',
    {
      includeOptional: true,
      strictInstallable: true,
      slotOverrides: {
        'identity-provider': 'org.keycloak/keycloak',
      },
    },
  );
  assert.equal(governed.ok, true, JSON.stringify(governed.conflicts));
  assert.deepEqual(
    governed.resolution.installOrder.map((i) => i.id).sort(),
    [
      'cl.blandskron/agnara',
      'io.prometheus/prometheus',
      'org.keycloak/keycloak',
      'org.openbao/openbao',
      'org.openpolicyagent/opa',
    ],
  );
  assert.deepEqual(governed.resolution.platformCompatibility.commonContainerPlatforms, [
    'linux/amd64',
    'linux/arm64',
  ]);

  // Verify supply-chain-hardened-delivery blueprint (100% third-party DevSecOps stack)
  const supplyChain = await resolveRegistryBlueprint(
    repoRoot,
    'cl.blandskron/supply-chain-hardened-delivery',
    {
      includeOptional: true,
      strictInstallable: true,
    },
  );
  assert.equal(supplyChain.ok, true, JSON.stringify(supplyChain.conflicts));
  assert.deepEqual(
    supplyChain.resolution.installOrder.map((i) => i.id).sort(),
    [
      'io.github.aquasecurity/trivy',
      'io.github.sigstore/cosign',
      'org.openbao/openbao',
      'org.openpolicyagent/opa',
      'org.opentofu/opentofu',
    ],
  );
  assert.deepEqual(supplyChain.resolution.platformCompatibility.commonContainerPlatforms, [
    'linux/amd64',
    'linux/arm64',
  ]);

  // Verify open-observability-stack (100% CNCF telemetry pipeline)
  const obsStack = await resolveRegistryBlueprint(
    repoRoot,
    'cl.blandskron/open-observability-stack',
    { includeOptional: true, strictInstallable: true },
  );
  assert.equal(obsStack.ok, true, JSON.stringify(obsStack.conflicts));
  assert.deepEqual(
    obsStack.resolution.installOrder.map((i) => i.id).sort(),
    [
      'io.jaegertracing/jaeger',
      'io.opentelemetry/opentelemetry-collector',
      'io.prometheus/prometheus',
    ],
  );

  // Verify governed-mcp-agent-gateway swapping KronIAM -> Keycloak
  const mcpGateway = await resolveRegistryBlueprint(
    repoRoot,
    'cl.blandskron/governed-mcp-agent-gateway',
    {
      includeOptional: true,
      strictInstallable: true,
      slotOverrides: {
        'identity-provider': 'org.keycloak/keycloak',
      },
    },
  );
  assert.equal(mcpGateway.ok, true, JSON.stringify(mcpGateway.conflicts));
  assert.deepEqual(
    mcpGateway.resolution.installOrder.map((i) => i.id).sort(),
    [
      'dev.agentgateway/agentgateway',
      'io.prometheus/prometheus',
      'org.keycloak/keycloak',
      'org.openpolicyagent/opa',
    ],
  );
  assert.deepEqual(mcpGateway.resolution.platformCompatibility.commonContainerPlatforms, [
    'linux/amd64',
    'linux/arm64',
  ]);
});

test('rejects non-conforming slot substitution and unknown slot names', async () => {
  const badCap = await resolveRegistryBlueprint(repoRoot, 'cl.blandskron/authenticated-rag-service', {
    slotOverrides: {
      'identity-provider': 'cl.blandskron/agnara',
      'nonexistent-slot': 'cl.blandskron/kroniam',
    },
  });

  assert.equal(badCap.ok, false);
  const codes = new Set(badCap.conflicts.map((c) => c.code));
  assert.ok(codes.has('UNKNOWN_SLOT'));
  assert.ok(codes.has('SLOT_CAPABILITY_MISSING'));
  assert.ok(codes.has('SLOT_TYPE_MISMATCH'));
});

test('KronRegistry has zero runtime or source coupling to KronForge', async () => {
  const pkg = await readJson(path.join(repoRoot, 'package.json'));
  assert.equal(pkg.dependencies, undefined);
  assert.equal(pkg.devDependencies, undefined);

  const codeDirs = [path.join(repoRoot, 'src'), path.join(repoRoot, 'scripts')];
  for (const dir of codeDirs) {
    const entries = await fs.readdir(dir, { recursive: true, withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.endsWith('.mjs')) continue;
      const fullPath = path.join(entry.parentPath ?? dir, entry.name);
      const source = await fs.readFile(fullPath, 'utf8');
      assert.equal(
        /kronforge/i.test(source),
        false,
        `Unexpected KronForge reference in runtime/tooling code: ${fullPath}`,
      );
    }
  }
});

test('blueprint CLI lists blueprints, evaluates JSON output, and exits non-zero on bad overrides', async () => {
  const { stdout: listOut } = await execFileAsync(
    process.execPath,
    [path.join(repoRoot, 'scripts', 'blueprint.mjs'), '--list', '--json'],
    { cwd: repoRoot },
  );
  const listDoc = JSON.parse(listOut);
  assert.equal(listDoc.blueprintCount, 11);

  const { stdout: evalOut } = await execFileAsync(
    process.execPath,
    [path.join(repoRoot, 'scripts', 'blueprint.mjs'), 'cl.blandskron/authenticated-rag-service', '--json'],
    { cwd: repoRoot },
  );
  const evalDoc = JSON.parse(evalOut);
  assert.equal(evalDoc.ok, true);
  assert.equal(evalDoc.slotBindings.length, 2);

  await assert.rejects(
    execFileAsync(
      process.execPath,
      [
        path.join(repoRoot, 'scripts', 'blueprint.mjs'),
        'cl.blandskron/authenticated-rag-service',
        '--bind',
        'identity-provider=cl.blandskron/agnara',
        '--json',
      ],
      { cwd: repoRoot },
    ),
    (error) => {
      const report = JSON.parse(error.stdout);
      assert.equal(report.ok, false);
      assert.ok(report.conflicts.some((c) => c.code === 'SLOT_CAPABILITY_MISSING'));
      return true;
    },
  );
});

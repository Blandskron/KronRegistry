import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import {
  DEFAULT_REGISTRY_POLICY,
  PACKAGE_ROOT,
  getComponent,
  listBlueprints,
  listCapabilities,
  listComponents,
  projectComponentView,
  resolveBlueprint,
  resolveStack,
  searchCatalog,
} from '../src/index.mjs';
import { readJson } from '../src/io/json-store.mjs';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

test('ESM SDK exports query, inspect, and resolve the bundled catalog with zero configuration', async () => {
  assert.equal(PACKAGE_ROOT, repoRoot);

  const index = await listComponents();
  assert.equal(index.componentCount, 26);

  const caps = await listCapabilities();
  assert.equal(caps.capabilityCount, 41);

  const bps = await listBlueprints();
  assert.equal(bps.blueprintCount, 11);

  const oidc = await searchCatalog({ capability: 'identity.oidc.provider', installable: true });
  assert.equal(oidc.schemaVersion, '1.0.0');
  assert.equal(oidc.returned, 2);
  assert.ok(oidc.query && typeof oidc.query === 'object');
  assert.deepEqual(
    oidc.matches.map((m) => m.id).sort(),
    ['cl.blandskron/kroniam', 'org.keycloak/keycloak'],
  );

  const kronrag = await getComponent('cl.blandskron/kronrag');
  assert.equal(kronrag.versioning.latest, '0.3.0');
  const kronragInstall = await getComponent('cl.blandskron/kronrag', { view: 'install' });
  assert.equal(kronragInstall.id, 'cl.blandskron/kronrag');
  assert.match(kronragInstall.primaryPackage.digest, /^sha256:[a-f0-9]{64}$/);
  assert.equal(projectComponentView(kronrag, 'compact').hasDigest, true);
  assert.equal(DEFAULT_REGISTRY_POLICY.officialNamespaces.has('cl.blandskron'), true);
  assert.equal(await getComponent('org.example/does-not-exist'), null);
  await assert.rejects(() => getComponent('not-an-id'));

  const stack = await resolveStack(['cl.blandskron/kronrag'], {
    includeOptional: true,
    strictInstallable: true,
  });
  assert.equal(stack.ok, true);
  assert.equal(stack.installOrder.length, 2);
  assert.equal(stack.platformCompatibility.compatible, true);
  assert.ok(Array.isArray(stack.platformCompatibility.allPlatforms));
  assert.ok(Array.isArray(stack.runtimeRequirements));
  assert.ok(stack.installOrder.every((item) => typeof item.digest === 'string'));

  const bp = await resolveBlueprint('cl.blandskron/governed-mcp-agent-gateway', {
    includeOptional: true,
    strictInstallable: true,
    slotOverrides: { 'identity-provider': 'org.keycloak/keycloak' },
  });
  assert.equal(bp.ok, true);
  assert.ok(Array.isArray(bp.activeWiring));
  assert.ok(Array.isArray(bp.securityPrerequisites));
  assert.ok(bp.resolution.installOrder.some((item) => item.id === 'org.keycloak/keycloak'));
});

test('package.json entry points, bins, exports, and TypeScript declarations all resolve to real files', async () => {
  const pkg = await readJson(path.join(repoRoot, 'package.json'));
  assert.equal(pkg.main, './src/index.mjs');
  assert.equal(pkg.types, './types/index.d.ts');
  assert.equal(pkg.sideEffects, false);
  assert.equal(
    pkg.readme,
    undefined,
    'package.json must not set a literal readme string so npm ingests README.md automatically',
  );

  const pathsToCheck = [
    pkg.main,
    pkg.types,
    pkg.bin.kronregistry,
    pkg.bin['kronregistry-mcp'],
    pkg.bin['kronregistry-api'],
    pkg.exports['.'].import,
    pkg.exports['.'].types,
    pkg.exports['./mcp'].import,
    pkg.exports['./api'].import,
  ];
  for (const rel of pathsToCheck) {
    assert.ok(typeof rel === 'string' && rel.length > 0, `Missing package path entry`);
    await fs.access(path.resolve(repoRoot, rel));
  }

  // Enforce 1:1 runtime ESM export parity with types/index.d.ts declarations
  const sdkNamespace = await import('../src/index.mjs');
  const dtsContent = await fs.readFile(path.join(repoRoot, 'types', 'index.d.ts'), 'utf8');
  const declaredExports = new Set(
    [...dtsContent.matchAll(/export\s+(?:declare\s+)?(?:function|const|let|var|class)\s+([A-Za-z0-9_]+)/g)].map(
      (m) => m[1],
    ),
  );
  const missingInDts = Object.keys(sdkNamespace).filter((name) => !declaredExports.has(name));
  assert.deepEqual(
    missingInDts,
    [],
    `Runtime ESM exports missing from types/index.d.ts: ${missingInDts.join(', ')}`,
  );
});

test('unified kronregistry CLI handles --version, --help, search, blueprint, and rejects unknown subcommands', async () => {
  const pkg = await readJson(path.join(repoRoot, 'package.json'));
  const cliPath = path.join(repoRoot, 'scripts', 'cli.mjs');

  const { stdout: verOut } = await execFileAsync(process.execPath, [cliPath, '--version'], { cwd: repoRoot });
  assert.equal(verOut.trim(), pkg.version);

  const { stdout: helpOut } = await execFileAsync(process.execPath, [cliPath, '--help'], { cwd: repoRoot });
  assert.match(helpOut, /KronRegistry CLI/);
  assert.match(helpOut, /search/);

  const { stdout: searchOut } = await execFileAsync(
    process.execPath,
    [cliPath, 'search', '--category', 'mcp-gateway', '--installable', '--json'],
    { cwd: repoRoot },
  );
  const parsed = JSON.parse(searchOut);
  assert.deepEqual(
    parsed.matches.map((m) => m.id),
    ['dev.agentgateway/agentgateway'],
  );

  const { stdout: getOut } = await execFileAsync(
    process.execPath,
    [cliPath, 'get', 'cl.blandskron/kroniam', '--view', 'install', '--json'],
    { cwd: repoRoot },
  );
  const parsedGet = JSON.parse(getOut);
  assert.equal(parsedGet.id, 'cl.blandskron/kroniam');
  assert.match(parsedGet.primaryPackage.digest, /^sha256:[a-f0-9]{64}$/);

  await assert.rejects(
    execFileAsync(process.execPath, [cliPath, 'get', 'org.example/does-not-exist'], { cwd: repoRoot }),
  );

  await assert.rejects(
    execFileAsync(process.execPath, [cliPath, 'nonexistent-cmd'], { cwd: repoRoot }),
  );
});

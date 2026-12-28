import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import {
  PACKAGE_ROOT,
  getComponent,
  listBlueprints,
  listCapabilities,
  listComponents,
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
  assert.equal(index.componentCount, 22);

  const caps = await listCapabilities();
  assert.equal(caps.capabilityCount, 38);

  const bps = await listBlueprints();
  assert.equal(bps.blueprintCount, 8);

  const oidc = await searchCatalog({ capability: 'identity.oidc.provider', installable: true });
  assert.deepEqual(
    oidc.matches.map((m) => m.id).sort(),
    ['cl.blandskron/kroniam', 'org.keycloak/keycloak'],
  );

  const kronrag = await getComponent('cl.blandskron/kronrag');
  assert.equal(kronrag.versioning.latest, '0.3.0');
  assert.equal(await getComponent('org.example/does-not-exist'), null);
  await assert.rejects(() => getComponent('not-an-id'));

  const stack = await resolveStack(['cl.blandskron/kronrag'], {
    includeOptional: true,
    strictInstallable: true,
  });
  assert.equal(stack.ok, true);
  assert.equal(stack.installOrder.length, 2);

  const bp = await resolveBlueprint('cl.blandskron/governed-mcp-agent-gateway', {
    includeOptional: true,
    strictInstallable: true,
    slotOverrides: { 'identity-provider': 'org.keycloak/keycloak' },
  });
  assert.equal(bp.ok, true);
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

  await assert.rejects(
    execFileAsync(process.execPath, [cliPath, 'nonexistent-cmd'], { cwd: repoRoot }),
  );
});

import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { validateRegistry } from '../src/application/registry-validator.mjs';
import { discoverBlueprintFiles, discoverManifestFiles, readJson } from '../src/io/json-store.mjs';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

test('Cycle 1 live catalog passes strict validation with zero errors and zero warnings', async () => {
  const report = await validateRegistry(repoRoot, {
    checkParity: true,
    referenceDate: new Date('2026-12-27T00:00:00Z'),
  });
  assert.equal(report.ok, true, JSON.stringify(report.errors, null, 2));
  assert.deepEqual(report.warnings, []);
  assert.equal(report.stats.components, 6);
});

test('Cycle 1 catalog accurately represents all six initial Blandskron components without fabricated releases', async () => {
  const index = await readJson(path.join(repoRoot, 'registry', 'v1', 'index.json'));
  const byId = new Map(index.components.map((component) => [component.id, component]));

  assert.deepEqual(
    [...byId.keys()].sort(),
    [
      'cl.blandskron/agnara',
      'cl.blandskron/krondesignsystem',
      'cl.blandskron/kroniam',
      'cl.blandskron/kronllm',
      'cl.blandskron/kronmcp',
      'cl.blandskron/kronrag',
    ],
  );

  // Stable published components
  assert.equal(byId.get('cl.blandskron/kroniam').lifecycle, 'stable');
  assert.equal(byId.get('cl.blandskron/kroniam').latestStable, '1.1.0');
  assert.equal(byId.get('cl.blandskron/kroniam').installable, true);

  assert.equal(byId.get('cl.blandskron/agnara').lifecycle, 'stable');
  assert.equal(byId.get('cl.blandskron/agnara').latestStable, '1.0.4');
  assert.equal(byId.get('cl.blandskron/agnara').installable, true);

  // Pre-1.0 published components
  assert.equal(byId.get('cl.blandskron/kronrag').lifecycle, 'beta');
  assert.equal(byId.get('cl.blandskron/kronrag').latest, '0.2.0');
  assert.equal(byId.get('cl.blandskron/kronrag').latestStable, null);
  assert.equal(byId.get('cl.blandskron/kronrag').installable, true);

  assert.equal(byId.get('cl.blandskron/krondesignsystem').lifecycle, 'alpha');
  assert.equal(byId.get('cl.blandskron/krondesignsystem').latest, '0.1.0-alpha.1');
  assert.equal(byId.get('cl.blandskron/krondesignsystem').latestStable, null);
  assert.equal(byId.get('cl.blandskron/krondesignsystem').skillsCount, 12);

  // Under-construction components must honestly declare no published version
  assert.equal(byId.get('cl.blandskron/kronllm').lifecycle, 'in-development');
  assert.equal(byId.get('cl.blandskron/kronllm').latest, null);
  assert.equal(byId.get('cl.blandskron/kronllm').installable, false);

  assert.equal(byId.get('cl.blandskron/kronmcp').lifecycle, 'in-development');
  assert.equal(byId.get('cl.blandskron/kronmcp').latest, null);
  assert.equal(byId.get('cl.blandskron/kronmcp').installable, false);
});

test('all relative $schema pointers across manifests and projections resolve to existing files', async () => {
  const manifestFiles = await discoverManifestFiles(
    path.join(repoRoot, 'catalog', 'v1', 'components'),
    repoRoot,
  );
  const blueprintFiles = await discoverBlueprintFiles(
    path.join(repoRoot, 'catalog', 'v1', 'blueprints'),
    repoRoot,
  );
  const filesToCheck = [
    path.join(repoRoot, 'catalog', 'v1', 'taxonomy.json'),
    path.join(repoRoot, 'registry', 'v1', 'index.json'),
    path.join(repoRoot, 'registry', 'v1', 'search-index.json'),
    path.join(repoRoot, 'registry', 'v1', 'compatibility.json'),
    path.join(repoRoot, 'registry', 'v1', 'blueprints.json'),
    path.join(repoRoot, '.well-known', 'kronregistry.json'),
    ...manifestFiles.map((f) => f.absolutePath),
    ...blueprintFiles.map((f) => f.absolutePath),
  ];

  for (const filePath of filesToCheck) {
    const doc = await readJson(filePath);
    assert.ok(typeof doc.$schema === 'string' && doc.$schema.length > 0, `${filePath} missing $schema`);
    const resolved = path.resolve(path.dirname(filePath), doc.$schema);
    await fs.access(resolved);
  }
});

test('CLI validate script succeeds in --json --strict mode', async () => {
  const { stdout } = await execFileAsync(
    process.execPath,
    [path.join(repoRoot, 'scripts', 'validate.mjs'), '--json', '--strict'],
    { cwd: repoRoot },
  );
  const parsed = JSON.parse(stdout);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.stats.components, 6);
  assert.deepEqual(parsed.errors, []);
  assert.deepEqual(parsed.warnings, []);
});

import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { runStaticSmokeCheck } from '../src/application/smoke-checker.mjs';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

test('static HTTP smoke check passes across all published discovery, schema, index, and manifest endpoints', async () => {
  const result = await runStaticSmokeCheck(repoRoot);
  assert.equal(result.ok, true, JSON.stringify(result.errors, null, 2));
  assert.deepEqual(result.errors, []);
  // discovery + 5 registry files + taxonomy + 7 schemas + llms.txt + 6 manifests = 21 endpoints
  assert.ok(result.checked >= 20, `Expected at least 20 checked endpoints, got ${result.checked}`);
});

test('static HTTP smoke check fails cleanly when a required static endpoint is missing', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'kronregistry-smoke-'));
  try {
    await fs.cp(path.join(repoRoot, '.well-known'), path.join(tmpDir, '.well-known'), { recursive: true });
    await fs.cp(path.join(repoRoot, 'schemas'), path.join(tmpDir, 'schemas'), { recursive: true });
    await fs.cp(path.join(repoRoot, 'catalog'), path.join(tmpDir, 'catalog'), { recursive: true });
    await fs.cp(path.join(repoRoot, 'registry'), path.join(tmpDir, 'registry'), { recursive: true });
    await fs.cp(path.join(repoRoot, 'portal'), path.join(tmpDir, 'portal'), { recursive: true });
    await fs.cp(path.join(repoRoot, 'api'), path.join(tmpDir, 'api'), { recursive: true });
    await fs.cp(path.join(repoRoot, 'index.html'), path.join(tmpDir, 'index.html'));
    await fs.cp(path.join(repoRoot, 'llms.txt'), path.join(tmpDir, 'llms.txt'));

    // Remove one published endpoint to verify failure detection
    await fs.rm(path.join(tmpDir, 'registry', 'v1', 'search-index.json'));

    const result = await runStaticSmokeCheck(tmpDir);
    assert.equal(result.ok, false);
    assert.ok(result.errors.some((e) => e.includes('search-index.json') && e.includes('404')));
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('smoke CLI exits 0 and emits machine-readable JSON report', async () => {
  const { stdout } = await execFileAsync(
    process.execPath,
    [path.join(repoRoot, 'scripts', 'smoke-site.mjs'), '--json'],
    { cwd: repoRoot },
  );
  const parsed = JSON.parse(stdout);
  assert.equal(parsed.ok, true);
  assert.deepEqual(parsed.errors, []);
});

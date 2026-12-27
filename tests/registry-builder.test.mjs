import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { buildRegistryProjections } from '../src/application/registry-builder.mjs';
import { validateRegistry } from '../src/application/registry-validator.mjs';
import { writeJson } from '../src/io/json-store.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

async function createThirdPartyFixtureRepo() {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'kronregistry-test-'));
  await fs.cp(path.join(repoRoot, 'schemas'), path.join(tmpDir, 'schemas'), { recursive: true });

  await writeJson(path.join(tmpDir, 'catalog', 'v1', 'taxonomy.json'), {
    $schema: '../../schemas/v1/taxonomy.schema.json',
    schemaVersion: '1.0.0',
    taxonomyVersion: '1.0.0',
    updatedAt: '2026-12-27',
    categories: [
      {
        id: 'data-storage',
        title: 'Data Storage',
        description: 'Storage and caching components.',
      },
    ],
    capabilities: [
      {
        id: 'cache.kv.in-memory',
        domain: 'data-storage',
        title: 'In-Memory Key-Value Cache',
        description: 'High-throughput key-value cache.',
      },
    ],
  });

  await writeJson(
    path.join(tmpDir, 'catalog', 'v1', 'components', 'org.example', 'open-cache', 'manifest.json'),
    {
      $schema: '../../../../../schemas/v1/component.schema.json',
      schemaVersion: '1.0.0',
      id: 'org.example/open-cache',
      namespace: 'org.example',
      name: 'open-cache',
      displayName: 'OpenCache',
      summary: 'Provider-neutral open-source key-value cache with zero Kron dependencies.',
      description: 'Standalone third-party component validating that KronRegistry works with zero Kron components.',
      category: 'data-storage',
      tags: ['cache', 'kv'],
      componentType: 'service',
      lifecycle: 'stable',
      vendor: {
        name: 'Example Foundation',
        url: 'https://example.org',
        repository: 'https://github.com/example/open-cache',
        maintainers: [{ name: 'Example Maintainers' }],
      },
      capabilities: [
        {
          id: 'cache.kv.in-memory',
          summary: 'In-memory key-value caching over RESP protocol.',
          maturity: 'stable',
        },
      ],
      versioning: {
        scheme: 'semver',
        latest: '2.0.0',
        latestStable: '2.0.0',
        versions: [{ version: '2.0.0', channel: 'stable', releasedAt: '2026-12-20' }],
      },
      requirements: {
        runtimes: [{ name: 'docker', required: true }],
        platforms: ['linux/amd64', 'linux/arm64'],
      },
      dependencies: { required: [], optional: [], runtimeServices: [] },
      compatibility: {
        standalone: true,
        ecosystemIndependent: true,
        protocols: ['RESP3'],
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
            identifier: 'ghcr.io/example/open-cache',
            version: '2.0.0',
            installCommand: 'docker pull ghcr.io/example/open-cache:2.0.0',
            role: 'primary',
          },
        ],
        remotes: [],
      },
      interfaces: {
        documentation: {
          readme: 'https://github.com/example/open-cache/blob/main/README.md',
        },
        apiContracts: [],
        skills: [],
      },
      governance: {
        license: 'BSD-3-Clause',
        licenseUrl: 'https://github.com/example/open-cache/blob/main/LICENSE',
        security: {
          policyUrl: 'https://github.com/example/open-cache/blob/main/SECURITY.md',
          externalAudit: false,
          knownLimitations: [],
        },
        validation: {
          status: 'verified',
          level: 'third-party',
          verifiedAt: '2026-12-27',
          verifiedBy: 'org.example/reviewers',
          evidence: [
            {
              kind: 'repository',
              url: 'https://github.com/example/open-cache',
              summary: 'Verified source repository and container release 2.0.0.',
            },
          ],
        },
      },
      extensions: {
        'org.example/metadata': { tier: 'community' },
      },
    },
  );

  return tmpDir;
}

test('builds deterministic projections for a third-party non-Kron catalog and detects parity drift', async () => {
  const tmpDir = await createThirdPartyFixtureRepo();
  try {
    const first = await buildRegistryProjections(tmpDir, { write: true });
    const firstIndexRaw = await fs.readFile(path.join(tmpDir, 'registry', 'v1', 'index.json'), 'utf8');
    const firstLlmsRaw = await fs.readFile(path.join(tmpDir, 'llms.txt'), 'utf8');

    const second = await buildRegistryProjections(tmpDir, { write: true });
    const secondIndexRaw = await fs.readFile(path.join(tmpDir, 'registry', 'v1', 'index.json'), 'utf8');
    const secondLlmsRaw = await fs.readFile(path.join(tmpDir, 'llms.txt'), 'utf8');

    assert.equal(first.index.componentCount, 1);
    assert.equal(second.index.componentCount, 1);
    assert.equal(firstIndexRaw, secondIndexRaw);
    assert.equal(firstLlmsRaw, secondLlmsRaw);

    const validReport = await validateRegistry(tmpDir, {
      referenceDate: new Date('2026-12-27T00:00:00Z'),
    });
    assert.equal(validReport.ok, true, JSON.stringify(validReport.errors));
    assert.deepEqual(validReport.warnings, []);

    // Introduce projection drift and verify validator catches it
    await fs.writeFile(path.join(tmpDir, 'llms.txt'), '# drifted\n', 'utf8');
    const driftedReport = await validateRegistry(tmpDir, {
      referenceDate: new Date('2026-12-27T00:00:00Z'),
    });
    assert.equal(driftedReport.ok, false);
    assert.ok(driftedReport.errors.some((e) => e.includes('llms.txt: out of sync')));
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

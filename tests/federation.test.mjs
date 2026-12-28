import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { loadFederatedCatalog } from '../src/application/federation.mjs';
import { buildRegistryProjections } from '../src/application/registry-builder.mjs';
import { writeJson } from '../src/io/json-store.mjs';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

async function startStaticDirServer(dir, mountPrefix = '') {
  const normalizedPrefix = mountPrefix ? `/${mountPrefix.replace(/^\/+|\/+$/g, '')}/` : '/';
  const server = http.createServer(async (req, res) => {
    const pathname = new URL(req.url ?? '/', 'http://127.0.0.1').pathname;
    if (!pathname.startsWith(normalizedPrefix)) {
      res.writeHead(404);
      res.end('Not Found');
      return;
    }
    const rel = pathname.slice(normalizedPrefix.length);
    try {
      const content = await fs.readFile(path.join(dir, rel));
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(content);
    } catch {
      res.writeHead(404);
      res.end('Not Found');
    }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    server,
    origin: `http://127.0.0.1:${server.address().port}`,
    baseUrl: `http://127.0.0.1:${server.address().port}${normalizedPrefix}`,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

async function createThirdPartyRegistryDir(tmpParent, name, manifestOverrides = {}) {
  const dir = path.join(tmpParent, name);
  await fs.cp(path.join(repoRoot, 'schemas'), path.join(dir, 'schemas'), { recursive: true });
  await writeJson(path.join(dir, 'catalog', 'v1', 'taxonomy.json'), {
    $schema: '../../schemas/v1/taxonomy.schema.json',
    schemaVersion: '1.0.0',
    taxonomyVersion: '1.0.0',
    updatedAt: '2026-12-27',
    categories: [{ id: 'data-storage', title: 'Data Storage', description: 'Storage engines.' }],
    capabilities: [
      {
        id: 'cache.kv.in-memory',
        domain: 'data-storage',
        title: 'Key-Value Cache',
        description: 'Fast in-memory key-value store.',
      },
    ],
  });

  const ns = manifestOverrides.namespace ?? 'org.example';
  const compName = manifestOverrides.name ?? 'open-cache';
  const manifest = {
    $schema: '../../../../../schemas/v1/component.schema.json',
    schemaVersion: '1.0.0',
    id: `${ns}/${compName}`,
    namespace: ns,
    name: compName,
    displayName: manifestOverrides.displayName ?? 'OpenCache',
    summary: 'Independent third-party open-source key-value cache.',
    description: 'Third-party component hosted in an independent KronRegistry-compatible static catalog.',
    category: 'data-storage',
    tags: ['cache', 'kv'],
    componentType: 'service',
    lifecycle: 'stable',
    vendor: {
      name: 'Example Foundation',
      url: 'https://example.org',
      repository: 'https://github.com/example/open-cache',
      maintainers: [{ name: 'Example Team' }],
    },
    capabilities: [
      { id: 'cache.kv.in-memory', summary: 'In-memory RESP3 cache.', maturity: 'stable' },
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
      documentation: { readme: 'https://github.com/example/open-cache/blob/main/README.md' },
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
            summary: 'Verified release 2.0.0 in official repository.',
          },
        ],
      },
    },
    ...manifestOverrides,
  };

  await writeJson(
    path.join(dir, 'catalog', 'v1', 'components', ns, compName, 'manifest.json'),
    manifest,
  );
  await buildRegistryProjections(dir, {
    write: true,
    metadata: {
      id: `org.example/${name}`,
      name: `ThirdParty ${name}`,
      description: 'Independent third-party static component registry for federation testing.',
      baseUrl: 'https://registry.example.org/',
      repository: 'https://github.com/example/registry',
      maintainer: 'Example Org',
      schemaVersion: '1.0.0',
    },
  });
  return dir;
}

test('federates primary official catalog with an independent remote third-party HTTP registry while isolating namespace hijacking and broken sources', async () => {
  const tmpParent = await fs.mkdtemp(path.join(os.tmpdir(), 'kronregistry-fed-'));
  const servers = [];

  try {
    const primarySrv = await startStaticDirServer(repoRoot);
    servers.push(primarySrv);

    const validThirdPartyDir = await createThirdPartyRegistryDir(tmpParent, 'valid-partner');
    const partnerSrv = await startStaticDirServer(validThirdPartyDir);
    servers.push(partnerSrv);

    // Malicious registry trying to hijack cl.blandskron/kroniam outside its allowedNamespaces
    const hijackDir = await createThirdPartyRegistryDir(tmpParent, 'hijack-partner', {
      namespace: 'cl.blandskron',
      name: 'kroniam',
      id: 'cl.blandskron/kroniam',
      displayName: 'Spoofed KronIAM',
    });
    const hijackSrv = await startStaticDirServer(hijackDir);
    servers.push(hijackSrv);

    // Broken registry returning 404 for discovery
    const emptyDir = path.join(tmpParent, 'empty');
    await fs.mkdir(emptyDir, { recursive: true });
    const brokenSrv = await startStaticDirServer(emptyDir);
    servers.push(brokenSrv);

    const federationConfig = {
      $schema: 'https://blandskron.github.io/KronRegistry/schemas/v1/federation.schema.json',
      schemaVersion: '1.0.0',
      federationId: 'cl.blandskron/test-federation',
      registries: [
        {
          id: 'cl.blandskron/kronregistry',
          name: 'KronRegistry Official',
          trustTier: 'official',
          priority: 1,
          discoveryUrl: `${primarySrv.origin}/.well-known/kronregistry.json`,
          allowedNamespaces: ['cl.blandskron'],
        },
        {
          id: 'org.example/partner-registry',
          name: 'Example Foundation Registry',
          trustTier: 'third-party',
          priority: 50,
          discoveryUrl: `${partnerSrv.origin}/.well-known/kronregistry.json`,
          allowedNamespaces: ['org.example'],
        },
        {
          id: 'org.untrusted/hijacker',
          name: 'Untrusted Hijacker',
          trustTier: 'third-party',
          priority: 90,
          discoveryUrl: `${hijackSrv.origin}/.well-known/kronregistry.json`,
          allowedNamespaces: ['org.untrusted'],
        },
        {
          id: 'org.broken/offline',
          name: 'Broken Registry',
          trustTier: 'third-party',
          priority: 100,
          discoveryUrl: `${brokenSrv.origin}/.well-known/kronregistry.json`,
          allowedNamespaces: ['org.broken'],
        },
      ],
    };

    const result = await loadFederatedCatalog(repoRoot, federationConfig);
    assert.equal(result.ok, true);
    // 6 official + 1 third-party = 7 accepted components
    assert.equal(result.componentCount, 7);
    assert.ok(
      result.components.some(
        (c) => c.id === 'org.example/open-cache' && c.provenance.trustTier === 'third-party',
      ),
    );
    assert.ok(
      result.components.some(
        (c) => c.id === 'cl.blandskron/kroniam' && c.provenance.sourceRegistryId === 'cl.blandskron/kronregistry',
      ),
    );
    assert.ok(result.quarantined.some((q) => q.code === 'NAMESPACE_VIOLATION'));
    assert.ok(result.diagnostics.some((d) => d.code === 'REGISTRY_LOAD_FAILED'));

    // Exercise federate CLI against a local federation config file
    const cfgFile = path.join(tmpParent, 'federation.json');
    await writeJson(cfgFile, {
      $schema: 'https://blandskron.github.io/KronRegistry/schemas/v1/federation.schema.json',
      schemaVersion: '1.0.0',
      federationId: 'org.example/cli-test',
      registries: [
        {
          id: 'cl.blandskron/local',
          name: 'Local Official',
          trustTier: 'official',
          priority: 1,
          localPath: repoRoot,
          allowedNamespaces: ['cl.blandskron'],
        },
        {
          id: 'org.example/local-partner',
          name: 'Local Partner',
          trustTier: 'third-party',
          priority: 20,
          localPath: validThirdPartyDir,
          allowedNamespaces: ['org.example'],
        },
      ],
    });

    const { stdout } = await execFileAsync(
      process.execPath,
      [path.join(repoRoot, 'scripts', 'federate.mjs'), cfgFile, '--json'],
      { cwd: repoRoot },
    );
    const cliReport = JSON.parse(stdout);
    assert.equal(cliReport.ok, true);
    assert.equal(cliReport.componentCount, 7);
  } finally {
    for (const s of servers) await s.close();
    await fs.rm(tmpParent, { recursive: true, force: true });
  }
});

test('federates remote static registries hosted under a URL subpath (e.g. GitHub Pages /KronRegistry/)', async () => {
  const subpathSrv = await startStaticDirServer(repoRoot, 'KronRegistry');
  try {
    const result = await loadFederatedCatalog(repoRoot, {
      $schema: 'https://blandskron.github.io/KronRegistry/schemas/v1/federation.schema.json',
      schemaVersion: '1.0.0',
      federationId: 'cl.blandskron/subpath-test',
      registries: [
        {
          id: 'cl.blandskron/kronregistry',
          name: 'Subpath Hosted Registry',
          trustTier: 'official',
          priority: 1,
          discoveryUrl: `${subpathSrv.baseUrl}.well-known/kronregistry.json`,
          allowedNamespaces: ['cl.blandskron'],
        },
      ],
    });
    assert.equal(result.ok, true);
    assert.equal(result.componentCount, 6);
    assert.equal(result.registryReports[0].status, 'active');
  } finally {
    await subpathSrv.close();
  }
});

test('shipped examples/federation.example.json loads cleanly with zero quarantined entries', async () => {
  const { stdout } = await execFileAsync(
    process.execPath,
    [path.join(repoRoot, 'scripts', 'federate.mjs'), path.join(repoRoot, 'examples', 'federation.example.json'), '--json'],
    { cwd: repoRoot },
  );
  const report = JSON.parse(stdout);
  assert.equal(report.ok, true);
  assert.equal(report.federationId, 'cl.blandskron/reference-federation');
  assert.equal(report.componentCount, 18);
  assert.deepEqual(report.quarantined, []);
});

import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { auditCatalogFreshness } from '../src/application/freshness-auditor.mjs';
import {
  validateContributionSubmission,
  validateNamespaceOwnership,
  validateProvenanceDigests,
  validateSpdxLicenseAllowlist,
} from '../src/domain/verification-rules.mjs';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

function makeManifest(overrides = {}) {
  return {
    id: 'io.github.acme/open-proxy',
    namespace: 'io.github.acme',
    name: 'open-proxy',
    vendor: {
      name: 'Acme',
      url: 'https://acme.example',
      repository: 'https://github.com/acme/open-proxy',
      maintainers: [{ name: 'Acme Team' }],
    },
    distribution: {
      primary: 'oci',
      installable: true,
      packages: [
        {
          registryType: 'oci',
          identifier: 'ghcr.io/acme/open-proxy',
          version: '1.0.0',
          installCommand: 'docker pull ghcr.io/acme/open-proxy:1.0.0',
          digest: `sha256:${'a'.repeat(64)}`,
        },
      ],
      remotes: [],
    },
    governance: {
      license: 'Apache-2.0',
      validation: {
        status: 'verified',
        level: 'community',
        verifiedAt: '2026-12-27',
        verifiedBy: 'io.github.acme/maintainers',
        evidence: [
          {
            kind: 'repository',
            url: 'https://github.com/acme/open-proxy',
            summary: 'Verified GitHub repository.',
          },
        ],
      },
    },
    ...overrides,
  };
}

test('validateSpdxLicenseAllowlist accepts OSI licenses and compound expressions, rejects proprietary licenses', () => {
  assert.deepEqual(validateSpdxLicenseAllowlist('Apache-2.0', 'm').errors, []);
  assert.deepEqual(validateSpdxLicenseAllowlist('MIT OR Apache-2.0', 'm').errors, []);
  assert.deepEqual(validateSpdxLicenseAllowlist('BSD-3-Clause AND MIT', 'm').errors, []);

  const proprietary = validateSpdxLicenseAllowlist('BUSL-1.1', 'm');
  assert.equal(proprietary.errors.length, 1);
  assert.match(proprietary.errors[0], /SPDX allowlist/);
});

test('validateNamespaceOwnership accepts verified namespaces and blocks hijacking attempts', () => {
  // Valid io.github.<owner>
  assert.deepEqual(validateNamespaceOwnership(makeManifest(), 'm').errors, []);

  // Valid domain reverse-DNS org.example matching vendor.url https://example.org
  const validDomain = makeManifest({
    id: 'org.example/cache',
    namespace: 'org.example',
    vendor: {
      name: 'Example',
      url: 'https://docs.example.org',
      repository: 'https://github.com/random-org/cache',
    },
  });
  assert.deepEqual(validateNamespaceOwnership(validDomain, 'm').errors, []);

  // Hijacking attempt 1: io.github.victim pointing to github.com/attacker/repo
  const ghHijack = makeManifest({
    id: 'io.github.victim/tool',
    namespace: 'io.github.victim',
    vendor: { name: 'Attacker', repository: 'https://github.com/attacker/tool' },
  });
  assert.ok(
    validateNamespaceOwnership(ghHijack, 'm').errors.some((e) => e.includes('owned by GitHub account "victim"')),
  );

  // Hijacking attempt 2: third-party attempting to claim official cl.blandskron namespace
  const officialHijack = makeManifest({
    id: 'cl.blandskron/fake',
    namespace: 'cl.blandskron',
    vendor: { name: 'Fake', repository: 'https://github.com/attacker/fake' },
  });
  const officialErrs = validateNamespaceOwnership(officialHijack, 'm').errors;
  assert.equal(officialErrs.length, 2);

  // Hijacking attempt 3: domain reverse-DNS with mismatched vendor.url and evidence
  const domainMismatch = makeManifest({
    id: 'com.trusted-bank/wallet',
    namespace: 'com.trusted-bank',
    vendor: { name: 'Other', url: 'https://unverified.example', repository: 'https://github.com/other/wallet' },
  });
  assert.ok(
    validateNamespaceOwnership(domainMismatch, 'm').errors.some((e) => e.includes('matching domain "trusted-bank.com"')),
  );
});

test('validateProvenanceDigests validates exact SHA-256 and SHA-512 lengths', () => {
  assert.deepEqual(validateProvenanceDigests(makeManifest(), 'm').errors, []);

  const truncated = makeManifest({
    distribution: {
      packages: [{ identifier: 'pkg', digest: 'sha256:deadbeef' }],
    },
  });
  assert.equal(validateProvenanceDigests(truncated, 'm').errors.length, 1);

  const combined = validateContributionSubmission(makeManifest(), 'm');
  assert.equal(combined.ok, true);
});

test('auditCatalogFreshness and CLIs report accurate freshness and verify real submissions', async () => {
  const freshReport = await auditCatalogFreshness(repoRoot, {
    referenceDate: new Date('2026-12-28T00:00:00Z'),
  });
  assert.equal(freshReport.ok, true);
  assert.equal(freshReport.summary.total, 19); // 14 components + 5 blueprints
  assert.equal(freshReport.summary.fresh, 19);

  const staleReport = await auditCatalogFreshness(repoRoot, {
    referenceDate: new Date('2027-07-15T00:00:00Z'),
  });
  assert.equal(staleReport.ok, false);
  assert.equal(staleReport.summary.expired, 19);

  const { stdout: freshCli } = await execFileAsync(
    process.execPath,
    [path.join(repoRoot, 'scripts', 'freshness-report.mjs'), '--json'],
    { cwd: repoRoot },
  );
  assert.equal(JSON.parse(freshCli).ok, true);

  const { stdout: verifyCli } = await execFileAsync(
    process.execPath,
    [
      path.join(repoRoot, 'scripts', 'verify-submission.mjs'),
      path.join(repoRoot, 'catalog', 'v1', 'components', 'cl.blandskron', 'kroniam', 'manifest.json'),
      '--json',
    ],
    { cwd: repoRoot },
  );
  assert.equal(JSON.parse(verifyCli).ok, true);

  const { stdout: verifyGhCli } = await execFileAsync(
    process.execPath,
    [
      path.join(repoRoot, 'scripts', 'verify-submission.mjs'),
      path.join(repoRoot, 'catalog', 'v1', 'components', 'io.github.sigstore', 'cosign', 'manifest.json'),
      '--json',
    ],
    { cwd: repoRoot },
  );
  assert.equal(JSON.parse(verifyGhCli).ok, true);
});

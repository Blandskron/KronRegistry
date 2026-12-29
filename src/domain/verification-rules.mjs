import { DEFAULT_REGISTRY_POLICY } from '../config/paths.mjs';

export const APPROVED_OSI_SPDX_LICENSES = new Set([
  '0BSD',
  'AGPL-3.0-only',
  'AGPL-3.0-or-later',
  'Apache-2.0',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'CC0-1.0',
  'EUPL-1.2',
  'GPL-2.0-only',
  'GPL-2.0-or-later',
  'GPL-3.0-only',
  'GPL-3.0-or-later',
  'ISC',
  'LGPL-2.1-only',
  'LGPL-3.0-only',
  'LGPL-3.0-or-later',
  'MIT',
  'MPL-2.0',
  'PostgreSQL',
  'Unlicense',
  'Zlib',
]);

export const APPROVED_SPDX_EXCEPTIONS = new Set([
  'Autoconf-exception-2.0',
  'Autoconf-exception-3.0',
  'Bison-exception-2.2',
  'Classpath-exception-2.0',
  'Font-exception-2.0',
  'GCC-exception-3.1',
  'LLVM-exception',
  'Libtool-exception',
  'Swift-exception',
  'Universal-FOSS-exception-1.0',
]);

function normalizeOfficialNamespaces(registryPolicy) {
  const raw = registryPolicy?.officialNamespaces ?? DEFAULT_REGISTRY_POLICY.officialNamespaces;
  if (raw instanceof Map) return raw;
  return new Map(Object.entries(raw ?? {}));
}

function parseUrlHost(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  try {
    return new URL(rawUrl).hostname.toLowerCase();
  } catch {
    return null;
  }
}

function parseGitHubOwner(repoUrl) {
  if (!repoUrl || typeof repoUrl !== 'string') return null;
  try {
    const parsed = new URL(repoUrl);
    if (parsed.hostname.toLowerCase() !== 'github.com') return null;
    const segments = parsed.pathname.split('/').filter(Boolean);
    return segments[0] ? segments[0].toLowerCase() : null;
  } catch {
    return null;
  }
}

function hostMatchesDomain(hostname, domain) {
  if (!hostname || !domain) return false;
  return hostname === domain || hostname.endsWith(`.${domain}`);
}

/**
 * Validates that every SPDX identifier inside a license expression is on the OSI allowlist.
 */
export function validateSpdxLicenseAllowlist(licenseExpr, label) {
  const errors = [];
  if (typeof licenseExpr !== 'string' || !licenseExpr.trim()) {
    return { errors: [`${label}: missing SPDX license expression`], warnings: [] };
  }

  // Validate balanced parentheses
  let depth = 0;
  for (const ch of licenseExpr) {
    if (ch === '(') depth += 1;
    else if (ch === ')') depth -= 1;
    if (depth < 0) {
      return {
        errors: [`${label}: unbalanced parentheses in SPDX license expression "${licenseExpr}"`],
        warnings: [],
      };
    }
  }
  if (depth !== 0) {
    return {
      errors: [`${label}: unbalanced parentheses in SPDX license expression "${licenseExpr}"`],
      warnings: [],
    };
  }

  const stripped = licenseExpr.replace(/[()]/g, ' ').replace(/\s+/g, ' ').trim();
  const parts = stripped.split(/\s+(?:OR|AND)\s+/);
  for (const part of parts) {
    const withSegments = part.split(/\s+WITH\s+/);
    if (withSegments.length > 2) {
      errors.push(`${label}: malformed WITH clause in "${licenseExpr}"`);
      continue;
    }
    const baseLicense = withSegments[0].trim();
    if (!APPROVED_OSI_SPDX_LICENSES.has(baseLicense)) {
      errors.push(
        `${label}: license "${baseLicense}" in "${licenseExpr}" is not in the approved open-source SPDX allowlist`,
      );
    }
    if (withSegments.length === 2) {
      const exceptionId = withSegments[1].trim();
      if (!APPROVED_SPDX_EXCEPTIONS.has(exceptionId)) {
        errors.push(
          `${label}: license exception "${exceptionId}" in "${licenseExpr}" is not in the approved SPDX exception allowlist`,
        );
      }
    }
  }

  return { errors, warnings: [] };
}

/**
 * Verifies namespace ownership and trust-tier alignment to prevent namespace hijacking
 * in first-party, community, and third-party submissions.
 */
export function validateNamespaceOwnership(manifest, label, options = {}) {
  const errors = [];
  const warnings = [];
  const ns = manifest.namespace;
  const level = manifest.governance?.validation?.level;
  const repoUrl = manifest.vendor?.repository;
  const vendorUrl = manifest.vendor?.url ?? null;
  const officialNamespaces = normalizeOfficialNamespaces(options.registryPolicy);

  if (officialNamespaces.has(ns)) {
    const rule = officialNamespaces.get(ns);
    if (level !== 'official') {
      errors.push(
        `${label}: namespace "${ns}" is reserved for official entries (got validation.level "${level}")`,
      );
    }
    const ghOwner = parseGitHubOwner(repoUrl);
    if (!ghOwner || !rule.allowedRepoOwners.includes(ghOwner)) {
      errors.push(
        `${label}: official namespace "${ns}" requires repository under GitHub owner "${rule.allowedRepoOwners.join('|')}" (got "${repoUrl}")`,
      );
    }
  } else {
    if (level === 'official') {
      errors.push(
        `${label}: validation.level "official" is reserved for official registry namespaces, not "${ns}"`,
      );
    }

    if (ns.startsWith('io.github.')) {
      // GitHub OIDC-compatible namespace: io.github.<owner>
      const expectedOwner = ns.slice('io.github.'.length).toLowerCase();
      const ghOwner = parseGitHubOwner(repoUrl);
      if (!ghOwner || ghOwner !== expectedOwner) {
        errors.push(
          `${label}: namespace "${ns}" requires vendor.repository owned by GitHub account "${expectedOwner}" (got "${repoUrl}")`,
        );
      }
    } else {
      // Domain reverse-DNS namespace (e.g., org.example -> example.org)
      const expectedDomain = ns.split('.').reverse().join('.').toLowerCase();
      const vendorHost = parseUrlHost(vendorUrl);
      const evidenceHosts = (manifest.governance?.validation?.evidence ?? [])
        .map((item) => parseUrlHost(item.url))
        .filter(Boolean);

      const domainMatched =
        hostMatchesDomain(vendorHost, expectedDomain) ||
        evidenceHosts.some((host) => hostMatchesDomain(host, expectedDomain));

      if (!domainMatched) {
        errors.push(
          `${label}: reverse-DNS namespace "${ns}" requires vendor.url or validation evidence matching domain "${expectedDomain}" (or use "io.github.<owner>" for GitHub-verified ownership)`,
        );
      }
    }
  }

  // Optional explicit ownershipProof validation
  const proof = manifest.governance?.validation?.ownershipProof;
  if (proof) {
    const targetLower = String(proof.verifiedTarget ?? '').toLowerCase();
    if (proof.method === 'github-oidc') {
      const ghOwner = parseGitHubOwner(repoUrl);
      if (!ghOwner || !targetLower.includes(ghOwner)) {
        errors.push(
          `${label}: ownershipProof (github-oidc) verifiedTarget "${proof.verifiedTarget}" does not match repository owner "${ghOwner ?? 'unknown'}"`,
        );
      }
    } else if (proof.method === 'dns-txt' || proof.method === 'well-known' || proof.method === 'static-host') {
      const domainToMatch = ns.startsWith('io.github.')
        ? 'github.com'
        : ns.split('.').reverse().join('.').toLowerCase();
      if (!targetLower.includes(domainToMatch)) {
        errors.push(
          `${label}: ownershipProof (${proof.method}) verifiedTarget "${proof.verifiedTarget}" does not match namespace domain "${domainToMatch}"`,
        );
      }
    }
  }

  return { errors, warnings };
}

/**
 * Validates cryptographic digest length on distribution packages when provided.
 */
export function validateProvenanceDigests(manifest, label) {
  const errors = [];
  for (const pkg of manifest.distribution?.packages ?? []) {
    if (!pkg.digest) continue;
    const isSha256 = /^sha256:[a-f0-9]{64}$/.test(pkg.digest);
    const isSha512 = /^sha512:[a-f0-9]{128}$/.test(pkg.digest);
    if (!isSha256 && !isSha512) {
      errors.push(
        `${label}: package "${pkg.identifier}" digest "${pkg.digest}" must be a full 64-hex sha256 or 128-hex sha512 hash`,
      );
    }
  }
  return { errors, warnings: [] };
}

export function validateContributionSubmission(manifest, label, options = {}) {
  const results = [
    validateSpdxLicenseAllowlist(manifest.governance?.license, label),
    validateNamespaceOwnership(manifest, label, options),
    validateProvenanceDigests(manifest, label),
  ];

  const errors = [];
  const warnings = [];
  for (const res of results) {
    errors.push(...res.errors);
    warnings.push(...res.warnings);
  }
  return { ok: errors.length === 0, errors, warnings };
}

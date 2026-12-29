import { buildPackageUrl } from '../domain/purl.mjs';
import { loadCanonicalCatalog } from './registry-builder.mjs';

const OSV_QUERYBATCH_URL = 'https://api.osv.dev/v1/querybatch';

const OSV_SUPPORTED_PURL_PREFIXES = [
  'pkg:pypi/',
  'pkg:npm/',
  'pkg:cargo/',
  'pkg:maven/',
  'pkg:golang/',
  'pkg:nuget/',
  'pkg:gem/',
  'pkg:composer/',
];

function isOsvQueryablePurl(purl) {
  return typeof purl === 'string' && OSV_SUPPORTED_PURL_PREFIXES.some((prefix) => purl.startsWith(prefix));
}

/**
 * Audits installable catalog packages against the public OSV.dev advisory API (read-only).
 * Strictly advisory (`autoMergeAllowed: false`); never mutates manifests automatically.
 */
export async function auditCatalogOsv(rootDir, options = {}) {
  const fetchImpl = options.fetch ?? globalThis.fetch;
  const endpoint = options.endpoint ?? OSV_QUERYBATCH_URL;
  const timeoutMs = options.timeoutMs ?? 15000;
  const { manifestRecords } = await loadCanonicalCatalog(rootDir);

  const queryItems = [];
  const skipped = [];

  for (const { manifest } of manifestRecords) {
    if (!manifest.distribution?.installable) {
      skipped.push({
        componentId: manifest.id,
        reason: 'not-installable',
      });
      continue;
    }

    let addedForComponent = false;
    for (const pkg of manifest.distribution.packages ?? []) {
      const purl = pkg.purl ?? buildPackageUrl(pkg, manifest.versioning?.latest ?? null);
      if (isOsvQueryablePurl(purl)) {
        queryItems.push({
          componentId: manifest.id,
          displayName: manifest.displayName,
          version: pkg.version ?? manifest.versioning?.latest ?? null,
          registryType: pkg.registryType,
          identifier: pkg.identifier,
          purl,
        });
        addedForComponent = true;
      }
    }

    if (!addedForComponent) {
      skipped.push({
        componentId: manifest.id,
        reason: 'no-osv-purl-ecosystem',
      });
    }
  }

  queryItems.sort((a, b) => a.componentId.localeCompare(b.componentId) || a.purl.localeCompare(b.purl));
  skipped.sort((a, b) => a.componentId.localeCompare(b.componentId));

  const findings = [];
  let error = null;

  if (queryItems.length > 0) {
    try {
      const response = await fetchImpl(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'User-Agent': 'KronRegistry-OsvAuditor/1.0.0',
        },
        body: JSON.stringify({
          queries: queryItems.map((item) => ({ package: { purl: item.purl } })),
        }),
        signal: AbortSignal.timeout(timeoutMs),
      });

      if (!response.ok) {
        throw new Error(`OSV API returned HTTP ${response.status}`);
      }

      const data = await response.json();
      const results = Array.isArray(data?.results) ? data.results : [];

      for (let i = 0; i < queryItems.length; i += 1) {
        const item = queryItems[i];
        const vulns = Array.isArray(results[i]?.vulns) ? results[i].vulns : [];
        if (vulns.length > 0) {
          findings.push({
            componentId: item.componentId,
            displayName: item.displayName,
            version: item.version,
            purl: item.purl,
            vulnerabilities: vulns.map((v) => ({
              id: v.id,
              modified: v.modified ?? null,
              advisoryUrl: `https://osv.dev/vulnerability/${encodeURIComponent(v.id)}`,
            })),
          });
        }
      }
    } catch (err) {
      error = err.message;
    }
  }

  return {
    schemaVersion: '1.0.0',
    advisoryOnly: true,
    autoMergeAllowed: false,
    endpoint,
    ok: error === null,
    error,
    summary: {
      totalComponents: manifestRecords.length,
      queriedPackages: queryItems.length,
      vulnerablePackages: findings.length,
      totalVulnerabilities: findings.reduce((acc, f) => acc + f.vulnerabilities.length, 0),
      skippedComponents: skipped.length,
    },
    findings,
    skipped,
  };
}

export function formatOsvAuditMarkdown(report) {
  const lines = [
    '# KronRegistry Advisory OSV Vulnerability Report',
    '',
    `- **Advisory Only:** \`true\` (\`autoMergeAllowed: false\`)`,
    `- **Queried PURL Packages:** ${report.summary.queriedPackages}`,
    `- **Vulnerable Packages:** ${report.summary.vulnerablePackages}`,
    `- **Total Advisories:** ${report.summary.totalVulnerabilities}`,
    `- **Skipped (OCI / non-OSV PURL or unreleased):** ${report.summary.skippedComponents}`,
    '',
  ];

  if (report.error) {
    lines.push(`> **Warning:** OSV query failed cleanly: \`${report.error}\``, '');
    return lines.join('\n');
  }

  if (report.findings.length === 0) {
    lines.push('No known OSV advisories matched the queried catalog PURLs.', '');
  } else {
    lines.push('| Component | Version | PURL | Advisories |', '| --- | --- | --- | --- |');
    for (const f of report.findings) {
      const refs = f.vulnerabilities.map((v) => `[${v.id}](${v.advisoryUrl})`).join(', ');
      lines.push(`| \`${f.componentId}\` | \`${f.version ?? 'n/a'}\` | \`${f.purl}\` | ${refs} |`);
    }
    lines.push('');
  }

  return lines.join('\n');
}

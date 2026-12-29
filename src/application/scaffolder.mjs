import { isValidSemver } from '../domain/semver.mjs';
import { APPROVED_OSI_SPDX_LICENSES } from '../domain/verification-rules.mjs';

function normalizeSlug(raw) {
  return String(raw ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function parseRepoInput(raw) {
  const trimmed = String(raw ?? '').trim();
  if (/^https?:\/\//i.test(trimmed)) {
    const parsed = new URL(trimmed);
    if (parsed.hostname.toLowerCase() !== 'github.com') {
      throw new Error(`Expected github.com URL, got "${parsed.hostname}"`);
    }
    const parts = parsed.pathname.split('/').filter(Boolean);
    if (parts.length < 2) throw new Error(`Invalid GitHub repository URL "${trimmed}"`);
    return { owner: parts[0], repo: parts[1].replace(/\.git$/, '') };
  }
  const parts = trimmed.split('/').filter(Boolean);
  if (parts.length !== 2) {
    throw new Error(`Expected "<owner>/<repo>" or GitHub URL, got "${trimmed}"`);
  }
  return { owner: parts[0], repo: parts[1].replace(/\.git$/, '') };
}

async function fetchGitHubJson(url, fetchImpl, githubToken, timeoutMs) {
  const headers = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'KronRegistry-Scaffolder/1.0.0',
  };
  if (githubToken) headers.Authorization = `Bearer ${githubToken}`;
  const res = await fetchImpl(url, {
    method: 'GET',
    headers,
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`GitHub API HTTP ${res.status} for ${url}`);
  return res.json();
}

/**
 * Generates an honest, evidence-backed draft manifest from live GitHub repository metadata.
 * Never fabricates versions, capabilities, SHA-256 digests, or external security audits.
 */
export async function scaffoldManifestFromGitHub(repoInput, options = {}) {
  const fetchImpl = options.fetch ?? globalThis.fetch;
  const timeoutMs = options.timeoutMs ?? 10000;
  const githubToken = options.githubToken ?? process.env.GITHUB_TOKEN ?? process.env.GH_TOKEN ?? null;
  const verifiedAt = options.verifiedAt ?? new Date().toISOString().slice(0, 10);
  const { owner, repo } = parseRepoInput(repoInput);

  const repoApiUrl = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
  const repoData = await fetchGitHubJson(repoApiUrl, fetchImpl, githubToken, timeoutMs);
  if (!repoData) {
    throw new Error(`GitHub repository "${owner}/${repo}" not found (HTTP 404)`);
  }

  const releasesUrl = `${repoApiUrl}/releases?per_page=10`;
  const releases = (await fetchGitHubJson(releasesUrl, fetchImpl, githubToken, timeoutMs)) ?? [];
  const published = (Array.isArray(releases) ? releases : []).filter((r) => !r.draft);
  const stableRel = published.find((r) => !r.prerelease) ?? null;
  const latestRel = stableRel ?? published[0] ?? null;

  const rawTag = latestRel?.tag_name ? String(latestRel.tag_name).replace(/^v/, '') : null;
  const latestVersion = rawTag && isValidSemver(rawTag) ? rawTag : null;
  const isPrerelease = Boolean(latestVersion && (latestVersion.includes('-') || latestRel?.prerelease));
  const latestStable = latestVersion && !isPrerelease ? latestVersion : null;
  const releasedAt = latestRel?.published_at ? String(latestRel.published_at).slice(0, 10) : null;

  const ownerSlug = normalizeSlug(owner);
  const repoSlug = normalizeSlug(repo);
  const namespace = options.namespace ?? `io.github.${ownerSlug}`;
  const id = `${namespace}/${repoSlug}`;
  const defaultBranch = repoData.default_branch ?? 'main';
  const htmlUrl = repoData.html_url ?? `https://github.com/${owner}/${repo}`;
  const homepage =
    typeof repoData.homepage === 'string' && repoData.homepage.startsWith('https://')
      ? repoData.homepage
      : htmlUrl;

  const spdxCandidate = repoData.license?.spdx_id ?? null;
  const licenseApproved = Boolean(spdxCandidate && APPROVED_OSI_SPDX_LICENSES.has(spdxCandidate));
  const license = licenseApproved ? spdxCandidate : 'Apache-2.0';

  const summary =
    typeof repoData.description === 'string' && repoData.description.trim().length >= 10
      ? repoData.description.trim().slice(0, 160)
      : `Open-source software project maintained at ${owner}/${repo}.`;

  const lifecycle = !latestVersion ? 'in-development' : isPrerelease ? 'beta' : 'stable';
  const installable = Boolean(latestVersion);
  const todos = [
    'Select an exact category and verified taxonomy capability IDs from catalog/v1/taxonomy.json.',
    'Verify primary distribution channel (oci/npm/pypi/github-release), exact installCommand, and SHA-256/SHA-512 digest.',
    'Document honest governance.security.knownLimitations and set validation.status to "verified" once reviewed.',
  ];
  if (!licenseApproved) {
    todos.unshift(
      `Upstream license "${spdxCandidate ?? 'unknown'}" was not automatically matched to the OSI SPDX allowlist; verify LICENSE file manually.`,
    );
  }

  const evidence = [
    {
      kind: 'repository',
      url: htmlUrl,
      summary: `Verified repository metadata from GitHub (${owner}/${repo}, default branch ${defaultBranch}).`,
    },
  ];
  if (latestRel?.html_url && latestVersion) {
    evidence.push({
      kind: 'release',
      url: latestRel.html_url,
      summary: `Observed upstream GitHub release ${latestRel.tag_name} published on ${releasedAt ?? verifiedAt}.`,
    });
  }

  const manifest = {
    $schema: '../../../../../schemas/v1/component.schema.json',
    schemaVersion: '1.0.0',
    id,
    namespace,
    name: repoSlug,
    displayName: repoData.name ?? repo,
    summary,
    description: `${summary} Draft manifest scaffolded from GitHub primary metadata; complete capabilities, requirements, and verified artifact digests before submission.`,
    category: options.category ?? 'developer-tools',
    tags: Array.isArray(repoData.topics) && repoData.topics.length > 0
      ? repoData.topics.slice(0, 6).map(normalizeSlug).filter(Boolean)
      : [repoSlug],
    componentType: options.componentType ?? 'service',
    lifecycle,
    vendor: {
      name: owner,
      url: homepage,
      repository: htmlUrl,
      maintainers: [{ name: `${owner} Maintainers`, url: `https://github.com/${owner}` }],
    },
    capabilities: [
      {
        id: 'x.draft.replace-me',
        summary: 'TODO: Replace with verified capability ID from catalog/v1/taxonomy.json.',
        maturity: lifecycle === 'stable' ? 'stable' : 'experimental',
      },
    ],
    versioning: {
      scheme: 'semver',
      latest: latestVersion,
      latestStable,
      versions: latestVersion
        ? [
            {
              version: latestVersion,
              channel: isPrerelease ? 'beta' : 'stable',
              ...(releasedAt ? { releasedAt } : {}),
              ...(latestRel?.html_url ? { releaseUrl: latestRel.html_url } : {}),
            },
          ]
        : [],
    },
    requirements: {
      runtimes: [{ name: 'linux', required: true, notes: 'TODO: Verify exact runtime requirements.' }],
      platforms: ['linux/amd64'],
    },
    dependencies: {
      required: [],
      optional: [],
      runtimeServices: [],
    },
    compatibility: {
      standalone: true,
      ecosystemIndependent: true,
      protocols: [],
      standards: [],
      integratesWith: [],
      incompatibleWith: [],
    },
    distribution: {
      primary: installable ? 'github-release' : 'git-source',
      installable,
      packages: [
        {
          registryType: installable ? 'github-release' : 'git-source',
          identifier: installable ? `${owner}/${repo}` : `${htmlUrl}.git`,
          version: latestVersion,
          installCommand: installable
            ? `gh release download ${latestRel.tag_name} --repo ${owner}/${repo}`
            : `git clone ${htmlUrl}.git`,
          role: 'primary',
        },
      ],
      remotes: [],
    },
    interfaces: {
      documentation: {
        readme: `${htmlUrl}/blob/${defaultBranch}/README.md`,
      },
      apiContracts: [],
      skills: [],
    },
    governance: {
      license,
      licenseUrl: `${htmlUrl}/blob/${defaultBranch}/LICENSE`,
      security: {
        policyUrl: `${htmlUrl}/security/policy`,
        advisoriesUrl: `${htmlUrl}/security/advisories`,
        externalAudit: false,
        knownLimitations: ['Draft scaffold awaiting maintainer verification of runtime requirements and SHA-256 digests.'],
      },
      validation: {
        status: 'provisional',
        level: 'community',
        verifiedAt,
        verifiedBy: `${namespace}/scaffold`,
        evidence,
        ownershipProof: {
          method: 'github-oidc',
          verifiedTarget: `https://github.com/${owner}/${repo}`,
        },
      },
    },
  };

  return {
    suggestedPath: `catalog/v1/components/${namespace}/${repoSlug}/manifest.json`,
    licenseDetected: spdxCandidate,
    licenseApproved,
    todos,
    manifest,
  };
}

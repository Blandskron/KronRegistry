import { compareSemver, isValidSemver } from '../domain/semver.mjs';
import { loadCanonicalCatalog } from './registry-builder.mjs';

function pickHighestSemver(candidates) {
  const valid = [...new Set(candidates.filter((v) => isValidSemver(v)))];
  if (valid.length === 0) return null;
  valid.sort((a, b) => compareSemver(b, a));
  return valid[0];
}

function pickHighestReleaseSemver(candidates) {
  const normalized = candidates.map((v) => String(v ?? '').replace(/^v/, ''));
  const stable = normalized.filter((v) => isValidSemver(v) && !v.includes('-'));
  if (stable.length > 0) {
    return pickHighestSemver(stable);
  }
  return pickHighestSemver(normalized);
}

function parseGitHubRepoSlug(repoUrl) {
  try {
    const parsed = new URL(repoUrl);
    if (parsed.hostname.toLowerCase() !== 'github.com') return null;
    const parts = parsed.pathname.split('/').filter(Boolean);
    if (parts.length < 2) return null;
    return `${parts[0]}/${parts[1].replace(/\.git$/, '')}`;
  } catch {
    return null;
  }
}

function isGitHubApiUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' && parsed.hostname.toLowerCase() === 'api.github.com';
  } catch {
    return false;
  }
}

function resolveGitHubToken(options = {}) {
  const candidate =
    options.githubToken !== undefined
      ? options.githubToken
      : (process.env.GITHUB_TOKEN ?? process.env.GH_TOKEN ?? null);
  if (typeof candidate !== 'string') return null;
  const trimmed = candidate.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function buildGitHubHeaders(url, githubToken) {
  if (!isGitHubApiUrl(url)) return {};
  const headers = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (githubToken) {
    headers.Authorization = `Bearer ${githubToken}`;
  }
  return headers;
}

async function fetchJson(url, fetchImpl, headers = {}, timeoutMs = 10000) {
  const response = await fetchImpl(url, {
    method: 'GET',
    headers: {
      Accept: 'application/json',
      'User-Agent': 'KronRegistry-ReleaseMonitor/1.3.0',
      ...headers,
    },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} from ${url}`);
  }
  return response.json();
}

export async function probePrimaryUpstream(manifest, options = {}) {
  const fetchImpl = options.fetch ?? globalThis.fetch;
  const timeoutMs = options.timeoutMs ?? 10000;
  const primaryType = manifest.distribution.primary;
  const primaryPkg =
    manifest.distribution.packages.find((p) => p.registryType === primaryType && p.role === 'primary') ??
    manifest.distribution.packages.find((p) => p.registryType === primaryType) ??
    manifest.distribution.packages[0];

  if (primaryType === 'oci' && primaryPkg?.identifier?.startsWith('docker.io/')) {
    const repoPath = primaryPkg.identifier.slice('docker.io/'.length);
    const url = `https://hub.docker.com/v2/repositories/${repoPath}/tags?page_size=100`;
    const data = await fetchJson(url, fetchImpl, {}, timeoutMs);
    const tags = (data.results ?? []).map((item) => item.name);
    const dockerLatest = pickHighestReleaseSemver(tags);
    if (dockerLatest && !dockerLatest.includes('-')) {
      return { source: 'docker-hub', url, upstreamLatest: dockerLatest };
    }
    const slug = parseGitHubRepoSlug(manifest.vendor.repository);
    if (!slug) {
      return { source: 'docker-hub', url, upstreamLatest: dockerLatest };
    }
    // Fall through to GitHub Releases when Docker Hub page 1 only has variant/OS-suffixed tags
  }

  if (primaryType === 'oci' && primaryPkg?.identifier?.startsWith('quay.io/')) {
    const repoPath = primaryPkg.identifier.slice('quay.io/'.length);
    const url = `https://quay.io/api/v1/repository/${repoPath}/tag/?limit=100&onlyActiveTags=true`;
    try {
      const data = await fetchJson(url, fetchImpl, {}, timeoutMs);
      const tags = (data.tags ?? []).map((item) => item.name);
      const quayLatest = pickHighestReleaseSemver(tags);
      if (quayLatest) {
        return { source: 'quay-io', url, upstreamLatest: quayLatest };
      }
    } catch {
      // Fall through cleanly to GitHub Releases when Quay.io is unreachable or rate-limited
    }
  }

  if (primaryType === 'oci' && primaryPkg?.identifier?.startsWith('ghcr.io/')) {
    const repoPath = primaryPkg.identifier.slice('ghcr.io/'.length);
    const tokenUrl = `https://ghcr.io/token?scope=${encodeURIComponent(`repository:${repoPath}:pull`)}&service=ghcr.io`;
    const tagsUrl = `https://ghcr.io/v2/${repoPath}/tags/list?n=100`;
    try {
      const tokenData = await fetchJson(tokenUrl, fetchImpl, {}, timeoutMs);
      const bearer = tokenData?.token ?? tokenData?.access_token;
      if (bearer) {
        const data = await fetchJson(tagsUrl, fetchImpl, { Authorization: `Bearer ${bearer}` }, timeoutMs);
        const ghcrLatest = pickHighestReleaseSemver(data.tags ?? []);
        if (ghcrLatest) {
          return { source: 'ghcr-io', url: tagsUrl, upstreamLatest: ghcrLatest };
        }
      }
    } catch {
      // Fall through cleanly to GitHub Releases when GHCR anonymous token/tags endpoint is unavailable
    }
  }

  if (primaryType === 'pypi' && primaryPkg?.identifier) {
    const url = `https://pypi.org/pypi/${encodeURIComponent(primaryPkg.identifier)}/json`;
    const data = await fetchJson(url, fetchImpl, {}, timeoutMs);
    const version = data.info?.version ?? null;
    return {
      source: 'pypi',
      url,
      upstreamLatest: version && isValidSemver(version) ? version : pickHighestSemver(Object.keys(data.releases ?? {})),
    };
  }

  if (primaryType === 'npm' && primaryPkg?.identifier) {
    const url = `https://registry.npmjs.org/${primaryPkg.identifier}`;
    const data = await fetchJson(url, fetchImpl, { Accept: 'application/vnd.npm.install-v1+json' }, timeoutMs);
    const latestTag = data['dist-tags']?.latest ?? null;
    return {
      source: 'npm',
      url,
      upstreamLatest:
        latestTag && isValidSemver(latestTag)
          ? latestTag
          : pickHighestSemver(Object.keys(data.versions ?? {})),
    };
  }

  // Fallback for git-source or github-release: inspect GitHub Releases
  const slug = parseGitHubRepoSlug(manifest.vendor.repository);
  if (slug) {
    const url = `https://api.github.com/repos/${slug}/releases?per_page=10`;
    const githubToken = resolveGitHubToken(options);
    const releases = await fetchJson(url, fetchImpl, buildGitHubHeaders(url, githubToken), timeoutMs);
    const published = (Array.isArray(releases) ? releases : []).filter((rel) => !rel.draft);
    const nonPrerelease = published.filter((rel) => !rel.prerelease);
    const pool = nonPrerelease.length > 0 ? nonPrerelease : published;
    const versions = pool.map((rel) => String(rel.tag_name ?? '').replace(/^v/, ''));
    return { source: 'github-releases', url, upstreamLatest: pickHighestReleaseSemver(versions) };
  }

  return { source: 'unsupported', url: manifest.vendor.repository, upstreamLatest: null };
}

/**
 * Checks all registered components against upstream package registries / GitHub Releases.
 * Strictly advisory and read-only (`autoMergeAllowed: false`).
 */
export async function checkUpstreamReleases(rootDir, options = {}) {
  const { manifestRecords } = await loadCanonicalCatalog(rootDir);
  const items = [];

  for (const { manifest } of manifestRecords) {
    const recordedLatest = manifest.versioning.latest;
    try {
      const probe = await probePrimaryUpstream(manifest, options);
      let status = 'up-to-date';
      let actionRequired = false;

      if (recordedLatest === null && probe.upstreamLatest === null) {
        status = 'unreleased';
      } else if (recordedLatest === null && probe.upstreamLatest !== null) {
        status = 'first-release-detected';
        actionRequired = true;
      } else if (recordedLatest !== null && probe.upstreamLatest === null) {
        status = 'upstream-not-found';
      } else if (compareSemver(probe.upstreamLatest, recordedLatest) > 0) {
        status = 'update-available';
        actionRequired = true;
      }

      items.push({
        id: manifest.id,
        displayName: manifest.displayName,
        lifecycle: manifest.lifecycle,
        recordedLatest,
        upstreamLatest: probe.upstreamLatest,
        source: probe.source,
        sourceUrl: probe.url,
        status,
        actionRequired,
        error: null,
      });
    } catch (error) {
      items.push({
        id: manifest.id,
        displayName: manifest.displayName,
        lifecycle: manifest.lifecycle,
        recordedLatest,
        upstreamLatest: null,
        source: manifest.distribution.primary,
        sourceUrl: manifest.vendor.repository,
        status: 'check-failed',
        actionRequired: false,
        error: error.message,
      });
    }
  }

  items.sort((a, b) => a.id.localeCompare(b.id));

  return {
    schemaVersion: '1.0.0',
    autoMergeAllowed: false,
    reviewPolicy:
      'Advisory report only. Any version bump requires verifying upstream changelogs, breaking changes, and security limitations before opening a human-reviewed PR.',
    summary: {
      total: items.length,
      upToDate: items.filter((i) => i.status === 'up-to-date').length,
      unreleased: items.filter((i) => i.status === 'unreleased').length,
      updatesAvailable: items.filter((i) => i.actionRequired).length,
      failed: items.filter((i) => i.status === 'check-failed').length,
    },
    items,
  };
}

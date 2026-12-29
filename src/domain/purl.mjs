/**
 * Pure zero-dependency ECMA-427 Package URL (PURL) builder for KronRegistry packages.
 */
export function buildPackageUrl(pkg, resolvedVersion) {
  if (!pkg || typeof pkg !== 'object') return null;
  if (typeof pkg.purl === 'string' && pkg.purl.startsWith('pkg:')) {
    return pkg.purl;
  }

  const version = resolvedVersion ?? (pkg.version && pkg.version !== 'unreleased' ? pkg.version : null);
  const id = String(pkg.identifier ?? '').trim();
  if (!id) return null;

  const verSuffix = version ? `@${encodeURIComponent(version)}` : '';

  if (pkg.registryType === 'oci') {
    const clean = id.replace(/^oci:\/\//, '');
    const parts = clean.split('/').filter(Boolean);
    const name = parts[parts.length - 1];
    const repoPrefix = parts.slice(0, -1).join('/');
    const qualifiers = repoPrefix ? `?repository_url=${encodeURIComponent(repoPrefix)}` : '';
    return `pkg:oci/${encodeURIComponent(name)}${verSuffix}${qualifiers}`;
  }

  if (pkg.registryType === 'pypi') {
    return `pkg:pypi/${encodeURIComponent(id.toLowerCase())}${verSuffix}`;
  }

  if (pkg.registryType === 'npm') {
    if (id.startsWith('@') && id.includes('/')) {
      const [scope, pkgName] = id.split('/', 2);
      return `pkg:npm/${encodeURIComponent(scope)}/${encodeURIComponent(pkgName)}${verSuffix}`;
    }
    return `pkg:npm/${encodeURIComponent(id)}${verSuffix}`;
  }

  if (pkg.registryType === 'github-release') {
    const clean = id.replace(/^https?:\/\/github\.com\//, '').replace(/@.+$/, '');
    const parts = clean.split('/').filter(Boolean);
    if (parts.length >= 2) {
      return `pkg:github/${encodeURIComponent(parts[0].toLowerCase())}/${encodeURIComponent(parts[1])}${verSuffix}`;
    }
  }

  if (pkg.registryType === 'cargo') {
    return `pkg:cargo/${encodeURIComponent(id)}${verSuffix}`;
  }

  if (pkg.registryType === 'maven' && id.includes(':')) {
    const [group, artifact] = id.split(':', 2);
    return `pkg:maven/${encodeURIComponent(group)}/${encodeURIComponent(artifact)}${verSuffix}`;
  }

  return `pkg:generic/${encodeURIComponent(id)}${verSuffix}`;
}

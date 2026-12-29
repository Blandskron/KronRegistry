import crypto from 'node:crypto';
import { REGISTRY_METADATA } from '../config/paths.mjs';
import { buildPackageUrl } from '../domain/purl.mjs';

function selectPackageForVersion(manifest, resolvedVersion) {
  const packages = manifest.distribution?.packages ?? [];
  const primaryType = manifest.distribution?.primary;
  if (resolvedVersion) {
    const exact =
      packages.find(
        (pkg) => pkg.registryType === primaryType && pkg.role === 'primary' && pkg.version === resolvedVersion,
      ) ?? packages.find((pkg) => pkg.registryType === primaryType && pkg.version === resolvedVersion);
    if (exact) return { pkg: exact, exactVersionMatch: true };
  }
  const fallback =
    packages.find((pkg) => pkg.registryType === primaryType && pkg.role === 'primary') ??
    packages.find((pkg) => pkg.registryType === primaryType) ??
    packages[0] ??
    null;
  return {
    pkg: fallback,
    exactVersionMatch: Boolean(fallback && resolvedVersion && fallback.version === resolvedVersion),
  };
}

/**
 * Generates a deterministic, read-only reproducible composition lockfile conforming to
 * schemas/v1/lockfile.schema.json, pinning SemVer versions, ECMA-427 PURLs, digests,
 * and explicit epistemic digest status ("verified" | "unknown" | "unverified-for-resolved-version").
 */
export function generateLockfile(resolutionPlan, manifestRecords, sourceMeta = {}) {
  const manifestById = new Map(manifestRecords.map((record) => [record.manifest.id, record.manifest]));

  const components = (resolutionPlan.installOrder ?? []).map((item) => {
    const manifest = manifestById.get(item.id);
    const { pkg, exactVersionMatch } = manifest
      ? selectPackageForVersion(manifest, item.resolvedVersion)
      : { pkg: null, exactVersionMatch: false };

    let digest = item.digest ?? null;
    let digestStatus = 'unknown';
    if (exactVersionMatch && pkg?.digest) {
      digest = pkg.digest;
      digestStatus = 'verified';
    } else if (!exactVersionMatch && item.resolvedVersion && pkg?.version && pkg.version !== 'unreleased') {
      digest = null;
      digestStatus = 'unverified-for-resolved-version';
    }

    return {
      id: item.id,
      version: item.resolvedVersion ?? null,
      lifecycle: item.lifecycle,
      installable: Boolean(item.installable),
      license: manifest?.governance?.license ?? null,
      registryType: pkg?.registryType ?? item.primaryDistribution ?? null,
      identifier: pkg?.identifier ?? null,
      purl: pkg ? buildPackageUrl(pkg, item.resolvedVersion) : null,
      digest,
      digestStatus,
      installCommand: item.installCommand ?? null,
      verifiedAt: manifest?.governance?.validation?.verifiedAt ?? null,
    };
  });

  const commonContainerPlatforms = [
    ...(resolutionPlan.platformCompatibility?.commonContainerPlatforms ?? []),
  ].sort();

  const source = {
    kind: sourceMeta.kind ?? 'stack',
    blueprintId: sourceMeta.blueprintId ?? null,
    blueprintVersion: sourceMeta.blueprintVersion ?? null,
  };

  const canonicalPayload = JSON.stringify({
    lockfileVersion: '1.0.0',
    source,
    commonContainerPlatforms,
    components,
  });
  const integrity = `sha256:${crypto.createHash('sha256').update(canonicalPayload).digest('hex')}`;

  return {
    schemaVersion: REGISTRY_METADATA.schemaVersion,
    lockfileVersion: '1.0.0',
    source,
    integrity,
    commonContainerPlatforms,
    components,
  };
}

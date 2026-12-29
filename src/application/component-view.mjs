export const VALID_COMPONENT_VIEWS = Object.freeze(['full', 'compact', 'install', 'security']);

function selectPrimaryPackage(manifest) {
  const packages = manifest.distribution?.packages ?? [];
  return (
    packages.find(
      (pkg) => pkg.registryType === manifest.distribution?.primary && pkg.role === 'primary',
    ) ??
    packages.find((pkg) => pkg.registryType === manifest.distribution?.primary) ??
    packages[0] ??
    null
  );
}

/**
 * Projects a canonical component manifest into a progressive disclosure view
 * ("full" | "compact" | "install" | "security") to minimize AI agent context token usage.
 */
export function projectComponentView(manifest, view = 'full') {
  if (!manifest || typeof manifest !== 'object') return manifest;
  if (view === 'full' || view === undefined) return manifest;

  const primaryPkg = selectPrimaryPackage(manifest);

  if (view === 'compact') {
    return {
      id: manifest.id,
      displayName: manifest.displayName,
      summary: manifest.summary,
      category: manifest.category,
      componentType: manifest.componentType,
      lifecycle: manifest.lifecycle,
      installable: Boolean(manifest.distribution?.installable),
      latest: manifest.versioning?.latest ?? null,
      latestStable: manifest.versioning?.latestStable ?? null,
      license: manifest.governance?.license ?? null,
      capabilities: (manifest.capabilities ?? []).map((cap) => cap.id),
      protocols: manifest.compatibility?.protocols ?? [],
      platforms: manifest.requirements?.platforms ?? [],
      primaryDistribution: manifest.distribution?.primary ?? null,
      externalAudit: Boolean(manifest.governance?.security?.externalAudit),
      hasDigest: Boolean(primaryPkg?.digest),
      verifiedAt: manifest.governance?.validation?.verifiedAt ?? null,
    };
  }

  if (view === 'install') {
    return {
      id: manifest.id,
      displayName: manifest.displayName,
      lifecycle: manifest.lifecycle,
      installable: Boolean(manifest.distribution?.installable),
      latest: manifest.versioning?.latest ?? null,
      latestStable: manifest.versioning?.latestStable ?? null,
      license: manifest.governance?.license ?? null,
      platforms: manifest.requirements?.platforms ?? [],
      runtimes: (manifest.requirements?.runtimes ?? []).map((rt) =>
        rt.version ? `${rt.name}${rt.version}` : rt.name,
      ),
      primaryPackage: primaryPkg
        ? {
            registryType: primaryPkg.registryType,
            identifier: primaryPkg.identifier,
            version: primaryPkg.version ?? null,
            digest: primaryPkg.digest ?? null,
            installCommand: primaryPkg.installCommand ?? null,
            ...(primaryPkg.provenance ? { provenance: primaryPkg.provenance } : {}),
          }
        : null,
      requiredDependencies: (manifest.dependencies?.required ?? []).map((dep) => ({
        ...(dep.componentId ? { componentId: dep.componentId } : {}),
        name: dep.name,
        versionRange: dep.versionRange,
      })),
      requiredServices: (manifest.dependencies?.runtimeServices ?? [])
        .filter((svc) => svc.required)
        .map((svc) => ({
          name: svc.name,
          ...(svc.versionConstraint ? { versionConstraint: svc.versionConstraint } : {}),
        })),
      securityNotice: {
        externalAudit: Boolean(manifest.governance?.security?.externalAudit),
        knownLimitations: manifest.governance?.security?.knownLimitations ?? [],
      },
      verifiedAt: manifest.governance?.validation?.verifiedAt ?? null,
    };
  }

  if (view === 'security') {
    return {
      id: manifest.id,
      lifecycle: manifest.lifecycle,
      installable: Boolean(manifest.distribution?.installable),
      latest: manifest.versioning?.latest ?? null,
      license: manifest.governance?.license ?? null,
      licenseUrl: manifest.governance?.licenseUrl ?? null,
      security: manifest.governance?.security ?? null,
      validation: manifest.governance?.validation ?? null,
      packages: (manifest.distribution?.packages ?? []).map((pkg) => ({
        registryType: pkg.registryType,
        identifier: pkg.identifier,
        version: pkg.version ?? null,
        digest: pkg.digest ?? null,
        provenance: pkg.provenance ?? null,
      })),
    };
  }

  throw new Error(
    `Invalid component view "${String(view)}": expected one of ${VALID_COMPONENT_VIEWS.join(', ')}`,
  );
}

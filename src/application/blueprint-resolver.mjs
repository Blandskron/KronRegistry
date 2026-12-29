import { REGISTRY_METADATA } from '../config/paths.mjs';
import { generateLockfile } from './lockfile.mjs';
import { computeDocumentEvidenceScore, tokenizeText } from './query-engine.mjs';
import { loadCanonicalCatalog } from './registry-builder.mjs';
import { parseComponentRequest, resolveComponentStack } from './resolver.mjs';

const STRICT_PROTOCOL_SIGNATURES = new Set([
  'resp2',
  'resp3',
  'otlp',
  'promql',
  'rego',
  'oidc',
  'openid',
  'saml',
  'mcp',
  'a2a',
  'nats',
]);

function manifestToEvidenceDoc(manifest) {
  return {
    installable: Boolean(manifest.distribution?.installable),
    lifecycle: manifest.lifecycle,
    hasDigest: (manifest.distribution?.packages ?? []).some((p) => Boolean(p.digest)),
    externalAudit: Boolean(manifest.governance?.security?.externalAudit),
    evidenceCount: (manifest.governance?.validation?.evidence ?? []).length,
    hasAdvisories: Boolean(manifest.governance?.security?.advisoriesUrl),
    hasApiContract: (manifest.interfaces?.apiContracts ?? []).length > 0,
    validationStatus: manifest.governance?.validation?.status ?? 'unverified',
    platforms: manifest.requirements?.platforms ?? [],
  };
}

function collectManifestProtocols(manifest) {
  const raw = [
    ...(manifest?.compatibility?.protocols ?? []),
    ...(manifest?.compatibility?.standards ?? []),
    ...(manifest?.capabilities ?? []).flatMap((c) => c.protocols ?? []),
  ].join(' ');
  return new Set(tokenizeText(raw));
}

function findCompatibleSubstitutes(slot, manifestRecords) {
  const reqCaps = slot.requiredCapabilities ?? [];
  const acceptedTypes = Array.isArray(slot.acceptedComponentTypes)
    ? new Set(slot.acceptedComponentTypes)
    : null;

  return manifestRecords
    .filter(({ manifest }) => {
      if (!manifest.distribution?.installable) return false;
      const provided = new Set((manifest.capabilities ?? []).map((c) => c.id));
      if (!reqCaps.every((cap) => provided.has(cap))) return false;
      if (acceptedTypes && !acceptedTypes.has(manifest.componentType)) return false;
      return true;
    })
    .map(({ manifest }) => ({
      id: manifest.id,
      displayName: manifest.displayName,
      lifecycle: manifest.lifecycle,
      latest: manifest.versioning?.latest ?? null,
      evidenceScore: computeDocumentEvidenceScore(manifestToEvidenceDoc(manifest)).total,
    }))
    .sort((a, b) =>
      b.evidenceScore !== a.evidenceScore ? b.evidenceScore - a.evidenceScore : a.id.localeCompare(b.id),
    );
}

function evaluateWiringCompatibility(edge, fromManifest, toManifest) {
  if (!fromManifest || !toManifest) {
    return { compatible: true, missingProtocols: [] };
  }

  const explicitIds = (edge.protocolIds ?? []).map((p) => p.toLowerCase());
  const toTokens = collectManifestProtocols(toManifest);
  const fromTokens = collectManifestProtocols(fromManifest);

  if (explicitIds.length > 0) {
    const missing = explicitIds.filter((pid) => {
      const pidTokens = tokenizeText(pid);
      return !pidTokens.some((tok) => toTokens.has(tok) || fromTokens.has(tok));
    });
    return { compatible: missing.length === 0, missingProtocols: missing };
  }

  // Infer concrete wire protocol tokens from edge.protocol (e.g., "RESP3 Application-Level Caching")
  const inferred = tokenizeText(edge.protocol).filter((tok) => STRICT_PROTOCOL_SIGNATURES.has(tok));
  if (inferred.length === 0) {
    return { compatible: true, missingProtocols: [] };
  }

  // At least one of the declared protocol signatures must be supported by the target (or both endpoints)
  const targetMatchesAny = inferred.some((tok) => toTokens.has(tok));
  if (!targetMatchesAny) {
    return { compatible: false, missingProtocols: inferred };
  }

  return { compatible: true, missingProtocols: [] };
}

/**
 * Evaluates a blueprint against the catalog with optional slot overrides (for example,
 * swapping a first-party default binding for a conforming third-party component),
 * discovering compatible substitutes, checking wiring protocol alignment, and optionally
 * emitting a reproducible PURL/SHA-256 lockfile.
 */
export function evaluateBlueprint(blueprintRecord, manifestRecords, options = {}) {
  const blueprint = blueprintRecord.blueprint ?? blueprintRecord;
  const includeOptional = options.includeOptional === true;
  const strictInstallable = options.strictInstallable !== false;
  const strictWiring = options.strictWiring === true;
  const includeLockfile = options.includeLockfile === true;
  const slotOverrides = options.slotOverrides ?? {};

  const manifestById = new Map(manifestRecords.map((record) => [record.manifest.id, record]));
  const slotById = new Map((blueprint.slots ?? []).map((slot) => [slot.id, slot]));

  const conflicts = [];
  const warnings = [];

  for (const overrideSlotId of Object.keys(slotOverrides).sort()) {
    if (!slotById.has(overrideSlotId)) {
      conflicts.push({
        code: 'UNKNOWN_SLOT',
        message: `Blueprint "${blueprint.id}" does not define slot "${overrideSlotId}".`,
        components: [],
      });
    }
  }

  const slotBindings = [];
  const activeSlotIds = new Set();
  const boundComponentBySlot = new Map();
  const resolverRequests = [];

  for (const slot of blueprint.slots ?? []) {
    const hasOverride = Object.hasOwn(slotOverrides, slot.id);
    const active = slot.required || includeOptional || hasOverride;
    if (!active) continue;

    activeSlotIds.add(slot.id);

    let boundId;
    let boundConstraint;
    let source;

    if (hasOverride) {
      const parsed = parseComponentRequest(slotOverrides[slot.id]);
      boundId = parsed.id;
      boundConstraint = parsed.constraint;
      source = 'override';
    } else {
      boundId = slot.defaultBinding.componentId;
      boundConstraint = slot.defaultBinding.versionRange;
      source = 'default';
    }

    boundComponentBySlot.set(slot.id, boundId);
    const record = manifestById.get(boundId);
    let missingCapabilities = [];
    let typeMismatch = false;

    if (!record) {
      conflicts.push({
        code: 'UNKNOWN_COMPONENT',
        message: `Slot "${slot.id}" references unknown component "${boundId}".`,
        components: [boundId],
      });
    } else {
      const provided = new Set((record.manifest.capabilities ?? []).map((c) => c.id));
      missingCapabilities = (slot.requiredCapabilities ?? []).filter((cap) => !provided.has(cap));
      if (missingCapabilities.length > 0) {
        conflicts.push({
          code: 'SLOT_CAPABILITY_MISSING',
          message: `Component "${boundId}" bound to slot "${slot.id}" is missing required capability(ies): ${missingCapabilities.join(', ')}.`,
          components: [boundId],
        });
      }

      if (
        Array.isArray(slot.acceptedComponentTypes) &&
        !slot.acceptedComponentTypes.includes(record.manifest.componentType)
      ) {
        typeMismatch = true;
        conflicts.push({
          code: 'SLOT_TYPE_MISMATCH',
          message: `Component "${boundId}" (${record.manifest.componentType}) is not an accepted type for slot "${slot.id}" ([${slot.acceptedComponentTypes.join(', ')}]).`,
          components: [boundId],
        });
      }

      resolverRequests.push({ id: boundId, constraint: boundConstraint });
    }

    slotBindings.push({
      slotId: slot.id,
      title: slot.title,
      required: slot.required,
      source,
      componentId: boundId,
      constraint: boundConstraint,
      requiredCapabilities: slot.requiredCapabilities,
      satisfied: Boolean(record) && missingCapabilities.length === 0 && !typeMismatch,
      missingCapabilities,
      compatibleSubstitutes: findCompatibleSubstitutes(slot, manifestRecords),
    });
  }

  const resolution = resolveComponentStack(manifestRecords, resolverRequests, {
    includeOptional: false,
    strictInstallable,
  });

  conflicts.push(...resolution.conflicts);
  warnings.push(...resolution.warnings);

  const activeWiring = (blueprint.wiring ?? [])
    .filter((edge) => activeSlotIds.has(edge.fromSlot) && activeSlotIds.has(edge.toSlot))
    .map((edge) => {
      const fromId = boundComponentBySlot.get(edge.fromSlot);
      const toId = boundComponentBySlot.get(edge.toSlot);
      const fromManifest = manifestById.get(fromId)?.manifest;
      const toManifest = manifestById.get(toId)?.manifest;
      const check = evaluateWiringCompatibility(edge, fromManifest, toManifest);

      if (!check.compatible) {
        const targetBucket = strictWiring || (edge.protocolIds?.length ?? 0) > 0 ? conflicts : warnings;
        targetBucket.push({
          code: 'WIRING_PROTOCOL_MISMATCH',
          message: `Wiring "${edge.fromSlot} -> ${edge.toSlot}" expects "${edge.protocol}", but "${toId}" declares protocols [${(toManifest?.compatibility?.protocols ?? []).join(', ')}].`,
          components: [fromId, toId].filter(Boolean).sort(),
        });
      }

      return {
        ...edge,
        protocolCompatible: check.compatible,
      };
    });

  const lockfile = includeLockfile
    ? generateLockfile(resolution, manifestRecords, {
        kind: 'blueprint',
        blueprintId: blueprint.id,
        blueprintVersion: blueprint.version,
      })
    : undefined;

  return {
    schemaVersion: REGISTRY_METADATA.schemaVersion,
    ok: conflicts.length === 0,
    blueprintId: blueprint.id,
    displayName: blueprint.displayName,
    version: blueprint.version,
    maturity: blueprint.maturity,
    options: {
      includeOptional,
      strictInstallable,
      strictWiring,
      slotOverrides,
    },
    slotBindings,
    activeWiring,
    securityPrerequisites: blueprint.securityPrerequisites ?? [],
    resolution,
    ...(lockfile ? { lockfile } : {}),
    conflicts,
    warnings,
  };
}

export async function resolveRegistryBlueprint(rootDir, blueprintId, options = {}) {
  const { manifestRecords, blueprintRecords } = await loadCanonicalCatalog(rootDir);
  const record = blueprintRecords.find((entry) => entry.blueprint.id === blueprintId);
  if (!record) {
    throw new Error(`Blueprint "${blueprintId}" not found in catalog`);
  }
  return evaluateBlueprint(record, manifestRecords, options);
}

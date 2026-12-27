import { REGISTRY_METADATA } from '../config/paths.mjs';
import { loadCanonicalCatalog } from './registry-builder.mjs';
import { parseComponentRequest, resolveComponentStack } from './resolver.mjs';

/**
 * Evaluates a blueprint against the catalog with optional slot overrides (for example,
 * swapping a first-party default binding for a conforming third-party component).
 */
export function evaluateBlueprint(blueprintRecord, manifestRecords, options = {}) {
  const blueprint = blueprintRecord.blueprint ?? blueprintRecord;
  const includeOptional = options.includeOptional === true;
  const strictInstallable = options.strictInstallable !== false;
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
    });
  }

  const resolution = resolveComponentStack(manifestRecords, resolverRequests, {
    includeOptional: false,
    strictInstallable,
  });

  conflicts.push(...resolution.conflicts);
  warnings.push(...resolution.warnings);

  const activeWiring = (blueprint.wiring ?? []).filter(
    (edge) => activeSlotIds.has(edge.fromSlot) && activeSlotIds.has(edge.toSlot),
  );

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
      slotOverrides,
    },
    slotBindings,
    activeWiring,
    securityPrerequisites: blueprint.securityPrerequisites ?? [],
    resolution,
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

import { REGISTRY_METADATA } from '../config/paths.mjs';
import { isValidSemverRange } from './semver-range.mjs';

const CUSTOM_CAPABILITY_PATTERN = /^x\.[a-z0-9]+(?:-[a-z0-9]+)*(?:\.[a-z0-9]+(?:-[a-z0-9]+)*){1,3}$/;
const WARNING_FRESHNESS_DAYS = 90;
const ERROR_FRESHNESS_DAYS = 180;

function daysBetween(isoDate, referenceDate) {
  const verifiedMs = Date.parse(`${isoDate}T00:00:00Z`);
  const refMs = Date.UTC(
    referenceDate.getUTCFullYear(),
    referenceDate.getUTCMonth(),
    referenceDate.getUTCDate(),
  );
  return Math.floor((refMs - verifiedMs) / (1000 * 60 * 60 * 24));
}

export function validateBlueprintPathParity(blueprint, relativePath, options = {}) {
  const errors = [];
  const expectedId = `${blueprint.namespace}/${blueprint.name}`;
  if (blueprint.id !== expectedId) {
    errors.push(`${relativePath}: id "${blueprint.id}" must equal "${expectedId}"`);
  }

  const expectedPath = `catalog/v1/blueprints/${blueprint.namespace}/${blueprint.name}/blueprint.json`;
  if (relativePath !== expectedPath) {
    errors.push(`${relativePath}: blueprint path must match "${expectedPath}"`);
  }

  const rawBase = options.baseUrl ?? options.registryPolicy?.canonicalBaseUrl ?? REGISTRY_METADATA.baseUrl;
  const baseUrl = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;
  const canonicalSchemaUrl = `${baseUrl}schemas/v1/blueprint.schema.json`;
  const validSchemas = new Set([
    '../../../../../schemas/v1/blueprint.schema.json',
    canonicalSchemaUrl,
  ]);
  if (!validSchemas.has(blueprint.$schema)) {
    errors.push(
      `${relativePath}: $schema must reference "../../../../../schemas/v1/blueprint.schema.json" or "${canonicalSchemaUrl}"`,
    );
  }

  return { errors, warnings: [] };
}

export function validateBlueprintTaxonomyAndSlots(blueprint, relativePath, taxonomyIndex) {
  const errors = [];
  const warnings = [];
  const slotIds = new Set();
  let requiredSlotCount = 0;

  for (const slot of blueprint.slots ?? []) {
    if (slotIds.has(slot.id)) {
      errors.push(`${relativePath}: duplicate slot id "${slot.id}"`);
    }
    slotIds.add(slot.id);
    if (slot.required) requiredSlotCount += 1;

    const allSlotCaps = [
      ...(slot.requiredCapabilities ?? []),
      ...(slot.optionalCapabilities ?? []),
    ];
    for (const capId of allSlotCaps) {
      if (!taxonomyIndex.capabilityIds.has(capId)) {
        if (CUSTOM_CAPABILITY_PATTERN.test(capId)) {
          warnings.push(
            `${relativePath}: slot "${slot.id}" capability "${capId}" uses custom extension namespace`,
          );
        } else {
          errors.push(
            `${relativePath}: slot "${slot.id}" references unregistered capability "${capId}"`,
          );
        }
      }
    }
  }

  if (requiredSlotCount === 0) {
    errors.push(`${relativePath}: blueprint must declare at least one required slot`);
  }

  for (const edge of blueprint.wiring ?? []) {
    if (!slotIds.has(edge.fromSlot)) {
      errors.push(`${relativePath}: wiring edge references unknown fromSlot "${edge.fromSlot}"`);
    }
    if (!slotIds.has(edge.toSlot)) {
      errors.push(`${relativePath}: wiring edge references unknown toSlot "${edge.toSlot}"`);
    }
    if (edge.fromSlot === edge.toSlot) {
      errors.push(`${relativePath}: wiring edge cannot connect slot "${edge.fromSlot}" to itself`);
    }
  }

  return { errors, warnings };
}

export function validateBlueprintBindings(blueprint, relativePath, manifestById) {
  const errors = [];
  const warnings = [];

  for (const slot of blueprint.slots ?? []) {
    const binding = slot.defaultBinding;
    if (!binding) continue;

    if (!isValidSemverRange(binding.versionRange)) {
      errors.push(
        `${relativePath}: slot "${slot.id}" defaultBinding has invalid SemVer versionRange "${binding.versionRange}"`,
      );
    }

    const record = manifestById.get(binding.componentId);
    if (!record) {
      errors.push(
        `${relativePath}: slot "${slot.id}" defaultBinding references unknown component "${binding.componentId}"`,
      );
      continue;
    }

    const manifest = record.manifest;
    const providedCaps = new Set((manifest.capabilities ?? []).map((c) => c.id));
    const missingCaps = (slot.requiredCapabilities ?? []).filter((cap) => !providedCaps.has(cap));
    if (missingCaps.length > 0) {
      errors.push(
        `${relativePath}: slot "${slot.id}" binding "${manifest.id}" does not satisfy required capability(ies): ${missingCaps.join(', ')}`,
      );
    }

    if (
      Array.isArray(slot.acceptedComponentTypes) &&
      !slot.acceptedComponentTypes.includes(manifest.componentType)
    ) {
      errors.push(
        `${relativePath}: slot "${slot.id}" binding "${manifest.id}" has componentType "${manifest.componentType}", expected one of [${slot.acceptedComponentTypes.join(', ')}]`,
      );
    }

    if (!manifest.distribution.installable) {
      errors.push(
        `${relativePath}: slot "${slot.id}" cannot bind non-installable component "${manifest.id}" (${manifest.lifecycle})`,
      );
    }

    if (slot.required && blueprint.maturity === 'stable' && manifest.lifecycle !== 'stable') {
      errors.push(
        `${relativePath}: stable blueprint cannot bind required slot "${slot.id}" to non-stable component "${manifest.id}" (${manifest.lifecycle})`,
      );
    }
  }

  return { errors, warnings };
}

export function validateBlueprintFreshness(blueprint, relativePath, options = {}) {
  const errors = [];
  const warnings = [];
  const referenceDate = options.referenceDate ?? new Date();

  const verifiedAt = blueprint.governance.validation.verifiedAt;
  const ageDays = daysBetween(verifiedAt, referenceDate);
  if (ageDays < -1) {
    errors.push(
      `${relativePath}: governance.validation.verifiedAt "${verifiedAt}" cannot be in the future`,
    );
  } else if (ageDays > ERROR_FRESHNESS_DAYS) {
    errors.push(
      `${relativePath}: governance.validation.verifiedAt "${verifiedAt}" is ${ageDays} days old (exceeds ${ERROR_FRESHNESS_DAYS}-day freshness limit)`,
    );
  } else if (ageDays > WARNING_FRESHNESS_DAYS) {
    warnings.push(
      `${relativePath}: governance.validation.verifiedAt "${verifiedAt}" is ${ageDays} days old (review recommended after ${WARNING_FRESHNESS_DAYS} days)`,
    );
  }

  return { errors, warnings };
}

import { REGISTRY_METADATA } from '../config/paths.mjs';
import { buildPackageUrl } from '../domain/purl.mjs';

/**
 * Deterministically builds the static typed Knowledge Graph projection (registry/v1/graph.json)
 * covering 10 explicit relation types with epistemic provenance ("verified" | "declared" | "inferred").
 */
export function generateKnowledgeGraphProjection(
  manifestRecords,
  blueprintRecords,
  metadata = REGISTRY_METADATA,
) {
  const sortedManifests = [...(manifestRecords ?? [])].sort((a, b) =>
    a.manifest.id.localeCompare(b.manifest.id),
  );
  const sortedBlueprints = [...(blueprintRecords ?? [])].sort((a, b) =>
    a.blueprint.id.localeCompare(b.blueprint.id),
  );

  const nodeMap = new Map();
  const edges = [];

  function addNode(id, type, props = {}) {
    const key = `${type}::${id}`;
    if (!nodeMap.has(key)) {
      nodeMap.set(key, { id, type, ...props });
    }
  }

  for (const { manifest } of sortedManifests) {
    addNode(manifest.id, 'Component', {
      displayName: manifest.displayName,
      category: manifest.category,
      lifecycle: manifest.lifecycle,
      installable: Boolean(manifest.distribution?.installable),
      license: manifest.governance?.license ?? null,
    });

    for (const cap of [...(manifest.capabilities ?? [])].sort((a, b) => a.id.localeCompare(b.id))) {
      addNode(cap.id, 'Capability');
      edges.push({
        from: manifest.id,
        to: cap.id,
        type: 'PROVIDES_CAPABILITY',
        provenance: manifest.governance?.validation?.status === 'verified' ? 'verified' : 'declared',
        maturity: cap.maturity,
      });
    }

    for (const capId of [...(manifest.dependencies?.requiredCapabilities ?? [])].sort()) {
      addNode(capId, 'Capability');
      edges.push({
        from: manifest.id,
        to: capId,
        type: 'REQUIRES_CAPABILITY',
        provenance: 'declared',
        required: true,
      });
    }

    for (const capId of [...(manifest.dependencies?.optionalCapabilities ?? [])].sort()) {
      addNode(capId, 'Capability');
      edges.push({
        from: manifest.id,
        to: capId,
        type: 'REQUIRES_CAPABILITY',
        provenance: 'declared',
        required: false,
      });
    }

    for (const dep of manifest.dependencies?.required ?? []) {
      if (!dep.componentId) continue;
      edges.push({
        from: manifest.id,
        to: dep.componentId,
        type: 'DEPENDS_ON',
        provenance: 'verified',
        required: true,
        versionRange: dep.versionRange,
      });
    }

    for (const dep of manifest.dependencies?.optional ?? []) {
      if (!dep.componentId) continue;
      edges.push({
        from: manifest.id,
        to: dep.componentId,
        type: 'DEPENDS_ON',
        provenance: 'verified',
        required: false,
        versionRange: dep.versionRange,
      });
    }

    for (const integ of manifest.compatibility?.integratesWith ?? []) {
      const target = integ.componentId ?? integ.target;
      edges.push({
        from: manifest.id,
        to: target,
        type: 'INTEGRATES_WITH',
        provenance: integ.verified ? 'verified' : 'declared',
        relationship: integ.relationship,
        verified: Boolean(integ.verified),
      });
    }

    for (const incompat of manifest.compatibility?.incompatibleWith ?? []) {
      const target = incompat.componentId ?? incompat.target;
      edges.push({
        from: manifest.id,
        to: target,
        type: 'INCOMPATIBLE_WITH',
        provenance: 'verified',
        reason: incompat.reason,
      });
    }

    for (const std of [...new Set(manifest.compatibility?.standards ?? [])].sort()) {
      addNode(std, 'Standard');
      edges.push({
        from: manifest.id,
        to: std,
        type: 'IMPLEMENTS_STANDARD',
        provenance: 'declared',
      });
    }

    for (const pkg of manifest.distribution?.packages ?? []) {
      const purl = buildPackageUrl(pkg, pkg.version !== 'unreleased' ? pkg.version : null);
      const artifactId = purl ?? `${pkg.registryType}:${pkg.identifier}@${pkg.version ?? 'unreleased'}`;
      addNode(artifactId, 'Artifact', {
        registryType: pkg.registryType,
        identifier: pkg.identifier,
        version: pkg.version ?? null,
        hasDigest: Boolean(pkg.digest),
      });
      edges.push({
        from: manifest.id,
        to: artifactId,
        type: 'DISTRIBUTES_ARTIFACT',
        provenance: pkg.digest ? 'verified' : 'declared',
        role: pkg.role ?? 'primary',
        digest: pkg.digest ?? null,
      });
    }
  }

  for (const { blueprint } of sortedBlueprints) {
    addNode(blueprint.id, 'Blueprint', {
      displayName: blueprint.displayName,
      version: blueprint.version,
      maturity: blueprint.maturity,
      architecturePattern: blueprint.architecturePattern,
    });

    for (const slot of blueprint.slots ?? []) {
      for (const reqCap of [...(slot.requiredCapabilities ?? [])].sort()) {
        addNode(reqCap, 'Capability');
        edges.push({
          from: blueprint.id,
          to: reqCap,
          type: 'REQUIRES_CAPABILITY',
          provenance: 'verified',
          slotId: slot.id,
          required: Boolean(slot.required),
        });
      }

      if (slot.defaultBinding?.componentId) {
        edges.push({
          from: slot.defaultBinding.componentId,
          to: blueprint.id,
          type: 'BELONGS_TO_BLUEPRINT',
          provenance: 'verified',
          slotId: slot.id,
          binding: 'default',
        });
      }
    }

    for (const wire of blueprint.wiring ?? []) {
      const fromSlot = (blueprint.slots ?? []).find((s) => s.id === wire.fromSlot);
      const toSlot = (blueprint.slots ?? []).find((s) => s.id === wire.toSlot);
      if (fromSlot?.defaultBinding?.componentId && toSlot?.defaultBinding?.componentId) {
        edges.push({
          from: fromSlot.defaultBinding.componentId,
          to: toSlot.defaultBinding.componentId,
          type: 'COMPATIBLE_WITH',
          provenance: wire.verified ? 'verified' : 'inferred',
          protocol: wire.protocol,
          viaBlueprint: blueprint.id,
        });
      }
    }
  }

  // Deterministically infer CAN_SUBSTITUTE edges (strictly labeled provenance: "inferred")
  for (let i = 0; i < sortedManifests.length; i += 1) {
    const target = sortedManifests[i].manifest;
    const targetCaps = new Set((target.capabilities ?? []).map((c) => c.id));
    if (targetCaps.size === 0) continue;

    for (let j = 0; j < sortedManifests.length; j += 1) {
      if (i === j) continue;
      const candidate = sortedManifests[j].manifest;
      if (candidate.category !== target.category || !candidate.distribution?.installable) continue;

      const candCaps = new Set((candidate.capabilities ?? []).map((c) => c.id));
      const sharedCapabilities = [...targetCaps].filter((cap) => candCaps.has(cap)).sort();
      const overlap = sharedCapabilities.length / targetCaps.size;
      if (sharedCapabilities.length > 0 && overlap >= 0.5) {
        const targetProtos = new Set((target.compatibility?.protocols ?? []).map((p) => p.toLowerCase()));
        const sharedProtocols = (candidate.compatibility?.protocols ?? [])
          .filter((p) => targetProtos.has(p.toLowerCase()))
          .sort();
        edges.push({
          from: candidate.id,
          to: target.id,
          type: 'CAN_SUBSTITUTE',
          provenance: 'inferred',
          capabilityOverlap: Number(overlap.toFixed(2)),
          sharedCapabilities,
          sharedProtocols,
        });
      }
    }
  }

  const nodes = [...nodeMap.values()].sort((a, b) =>
    a.type !== b.type ? a.type.localeCompare(b.type) : a.id.localeCompare(b.id),
  );
  edges.sort((a, b) => {
    if (a.type !== b.type) return a.type.localeCompare(b.type);
    if (a.from !== b.from) return a.from.localeCompare(b.from);
    if (a.to !== b.to) return a.to.localeCompare(b.to);
    return JSON.stringify(a).localeCompare(JSON.stringify(b));
  });

  const relationCounts = {};
  for (const edge of edges) {
    relationCounts[edge.type] = (relationCounts[edge.type] ?? 0) + 1;
  }

  return {
    $schema: '../../schemas/v1/graph.schema.json',
    schemaVersion: metadata.schemaVersion,
    nodeCount: nodes.length,
    edgeCount: edges.length,
    relationCounts,
    nodes,
    edges,
  };
}

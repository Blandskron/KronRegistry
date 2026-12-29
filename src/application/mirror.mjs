import fs from 'node:fs/promises';
import path from 'node:path';
import { REGISTRY_METADATA, createRegistryPaths } from '../config/paths.mjs';
import { writeJson } from '../io/json-store.mjs';
import { loadFederatedCatalog } from './federation.mjs';
import {
  generateBlueprintsProjection,
  generateDiscoveryDocument,
  generateIndexProjection,
} from './registry-builder.mjs';
import {
  generateRevocationsProjection,
  generateSnapshotProjection,
} from './trust-snapshot.mjs';

/**
 * Mirrors a verified federated catalog into a self-contained air-gapped static directory
 * with deterministic manifests, blueprints, discovery metadata, and a TUF-lite snapshot.json.
 */
export async function mirrorFederatedCatalog(rootDir, federationConfig, outDir, options = {}) {
  const federated = await loadFederatedCatalog(rootDir, federationConfig, options);
  if (!federated.ok) {
    return {
      ok: false,
      outDir: path.resolve(outDir),
      componentCount: 0,
      blueprintCount: 0,
      catalogDigest: null,
      federated,
    };
  }

  const resolvedOut = path.resolve(outDir);
  const paths = createRegistryPaths(rootDir);
  await fs.mkdir(resolvedOut, { recursive: true });

  // Copy schemas and taxonomy so the air-gapped mirror is completely self-contained
  await fs.cp(paths.schemasDir, path.join(resolvedOut, 'schemas', 'v1'), { recursive: true });
  const taxonomyRaw = await fs.readFile(paths.taxonomyFile, 'utf8');
  await fs.mkdir(path.join(resolvedOut, 'catalog', 'v1'), { recursive: true });
  await fs.writeFile(path.join(resolvedOut, 'catalog', 'v1', 'taxonomy.json'), taxonomyRaw, 'utf8');
  const taxonomy = JSON.parse(taxonomyRaw);

  const mirrorMetadata = {
    ...REGISTRY_METADATA,
    id: federated.federationId ?? REGISTRY_METADATA.id,
    name: options.name ?? `Mirror (${federated.federationId ?? 'federated'})`,
    baseUrl: options.baseUrl ?? REGISTRY_METADATA.baseUrl,
  };

  const snapshotTargets = new Map();
  snapshotTargets.set('catalog/v1/taxonomy.json', taxonomyRaw);

  const manifestRecords = [];
  for (const comp of federated.components) {
    const relPath = `catalog/v1/components/${comp.manifest.namespace}/${comp.manifest.name}/manifest.json`;
    const dest = path.join(resolvedOut, relPath);
    const content = `${JSON.stringify(comp.manifest, null, 2)}\n`;
    await fs.mkdir(path.dirname(dest), { recursive: true });
    await fs.writeFile(dest, content, 'utf8');
    snapshotTargets.set(relPath, content);
    manifestRecords.push({ relativePath: relPath, manifest: comp.manifest });
  }

  const blueprintRecords = [];
  for (const bp of federated.blueprints ?? []) {
    const relPath = `catalog/v1/blueprints/${bp.blueprint.namespace}/${bp.blueprint.name}/blueprint.json`;
    const dest = path.join(resolvedOut, relPath);
    const content = `${JSON.stringify(bp.blueprint, null, 2)}\n`;
    await fs.mkdir(path.dirname(dest), { recursive: true });
    await fs.writeFile(dest, content, 'utf8');
    snapshotTargets.set(relPath, content);
    blueprintRecords.push({ relativePath: relPath, blueprint: bp.blueprint });
  }

  const index = generateIndexProjection(manifestRecords, taxonomy, mirrorMetadata);
  const blueprints = generateBlueprintsProjection(blueprintRecords, mirrorMetadata);
  const revocations = generateRevocationsProjection({ revocations: [] }, mirrorMetadata);
  const discovery = generateDiscoveryDocument(mirrorMetadata);

  const indexText = `${JSON.stringify(index, null, 2)}\n`;
  const bpText = `${JSON.stringify(blueprints, null, 2)}\n`;
  const revText = `${JSON.stringify(revocations, null, 2)}\n`;
  snapshotTargets.set('registry/v1/index.json', indexText);
  snapshotTargets.set('registry/v1/blueprints.json', bpText);
  snapshotTargets.set('registry/v1/revocations.json', revText);

  const snapshot = generateSnapshotProjection(snapshotTargets, mirrorMetadata);

  await Promise.all([
    writeJson(path.join(resolvedOut, '.well-known', 'kronregistry.json'), discovery),
    writeJson(path.join(resolvedOut, 'registry', 'v1', 'index.json'), index),
    writeJson(path.join(resolvedOut, 'registry', 'v1', 'blueprints.json'), blueprints),
    writeJson(path.join(resolvedOut, 'registry', 'v1', 'revocations.json'), revocations),
    writeJson(path.join(resolvedOut, 'registry', 'v1', 'snapshot.json'), snapshot),
    writeJson(path.join(resolvedOut, 'mirror-report.json'), {
      schemaVersion: '1.0.0',
      federationId: federated.federationId,
      componentCount: manifestRecords.length,
      blueprintCount: blueprintRecords.length,
      quarantinedCount: federated.quarantined.length,
      catalogDigest: snapshot.catalogDigest,
      registries: federated.registryReports,
    }),
  ]);

  return {
    ok: true,
    outDir: resolvedOut,
    componentCount: manifestRecords.length,
    blueprintCount: blueprintRecords.length,
    quarantinedCount: federated.quarantined.length,
    catalogDigest: snapshot.catalogDigest,
    snapshot,
  };
}

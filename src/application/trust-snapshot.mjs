import crypto from 'node:crypto';
import { REGISTRY_METADATA } from '../config/paths.mjs';

function normalizeUtf8Buffer(content) {
  if (Buffer.isBuffer(content)) {
    const asText = content.toString('utf8');
    return Buffer.from(asText.replaceAll('\r\n', '\n'), 'utf8');
  }
  return Buffer.from(String(content).replaceAll('\r\n', '\n'), 'utf8');
}

function sha256Hex(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

/**
 * Generates the deterministic static revocations projection (`registry/v1/revocations.json`).
 */
export function generateRevocationsProjection(canonicalRevocations, metadata = REGISTRY_METADATA) {
  const list = [...(canonicalRevocations?.revocations ?? [])].sort((a, b) => {
    const byId = a.componentId.localeCompare(b.componentId);
    if (byId !== 0) return byId;
    return (a.revokedAt ?? '').localeCompare(b.revokedAt ?? '');
  });

  return {
    $schema: '../../schemas/v1/revocations.schema.json',
    schemaVersion: metadata.schemaVersion,
    registryId: metadata.id,
    revokedCount: list.length,
    revocations: list,
  };
}

/**
 * Builds the canonical signing payload for a TUF-lite snapshot (excluding any signature field).
 */
export function buildSnapshotSigningPayload(snapshot) {
  const canonical = {
    schemaVersion: snapshot.schemaVersion,
    spec: snapshot.spec,
    registryId: snapshot.registryId,
    catalogDigest: snapshot.catalogDigest,
    targetCount: snapshot.targetCount,
    targets: snapshot.targets,
  };
  return Buffer.from(JSON.stringify(canonical), 'utf8');
}

/**
 * Generates a deterministic TUF-lite static snapshot covering all static JSON files,
 * manifests, blueprints, and taxonomy under the registry root.
 */
export function generateSnapshotProjection(targetContentsMap, metadata = REGISTRY_METADATA) {
  const sortedPaths = [...targetContentsMap.keys()].sort((a, b) => a.localeCompare(b));
  const targets = {};

  for (const relPath of sortedPaths) {
    const buf = normalizeUtf8Buffer(targetContentsMap.get(relPath));
    targets[relPath] = {
      sha256: sha256Hex(buf),
      bytes: buf.byteLength,
    };
  }

  const catalogDigest = `sha256:${sha256Hex(Buffer.from(JSON.stringify(targets), 'utf8'))}`;

  return {
    $schema: '../../schemas/v1/snapshot.schema.json',
    schemaVersion: metadata.schemaVersion,
    spec: 'kronregistry-tuf-lite-v1',
    registryId: metadata.id,
    catalogDigest,
    targetCount: sortedPaths.length,
    targets,
  };
}

/**
 * Signs a TUF-lite snapshot using an Ed25519 PEM private key (Node.js native node:crypto).
 */
export function signSnapshot(snapshot, privateKeyPem, keyId = 'default') {
  const payload = buildSnapshotSigningPayload(snapshot);
  const sig = crypto.sign(null, payload, privateKeyPem);
  return {
    ...snapshot,
    signature: {
      algorithm: 'ed25519',
      keyId,
      value: sig.toString('base64'),
    },
  };
}

/**
 * Verifies an Ed25519 signature and catalogDigest integrity on a TUF-lite snapshot.
 */
export function verifySnapshotSignature(snapshot, publicKeyPem) {
  if (!snapshot || typeof snapshot !== 'object') {
    return { ok: false, error: 'Snapshot must be a JSON object' };
  }

  const recomputedDigest = `sha256:${sha256Hex(Buffer.from(JSON.stringify(snapshot.targets ?? {}), 'utf8'))}`;
  if (snapshot.catalogDigest !== recomputedDigest) {
    return {
      ok: false,
      error: `Snapshot catalogDigest mismatch (expected ${recomputedDigest}, got ${snapshot.catalogDigest})`,
    };
  }

  if (!snapshot.signature) {
    return { ok: false, error: 'Snapshot is unsigned (missing signature object)' };
  }
  if (snapshot.signature.algorithm !== 'ed25519') {
    return { ok: false, error: `Unsupported snapshot signature algorithm "${snapshot.signature.algorithm}"` };
  }

  try {
    const payload = buildSnapshotSigningPayload(snapshot);
    const sigBytes = Buffer.from(snapshot.signature.value, 'base64');
    const verified = crypto.verify(null, payload, publicKeyPem, sigBytes);
    return verified
      ? { ok: true, keyId: snapshot.signature.keyId, error: null }
      : { ok: false, error: 'Ed25519 signature verification failed' };
  } catch (error) {
    return { ok: false, error: `Signature verification error: ${error.message}` };
  }
}

/**
 * Verifies a fetched target payload against the SHA-256 hash recorded in snapshot.json.
 */
export function verifySnapshotTarget(snapshot, relPath, rawContent) {
  const entry = snapshot?.targets?.[relPath];
  if (!entry) {
    return {
      ok: false,
      expectedSha256: null,
      actualSha256: null,
      reason: `Target "${relPath}" is not recorded in snapshot.json`,
    };
  }
  const actualSha256 = sha256Hex(normalizeUtf8Buffer(rawContent));
  if (actualSha256 !== entry.sha256) {
    return {
      ok: false,
      expectedSha256: entry.sha256,
      actualSha256,
      reason: `SHA-256 mismatch for "${relPath}" (expected ${entry.sha256}, got ${actualSha256})`,
    };
  }
  return { ok: true, expectedSha256: entry.sha256, actualSha256, reason: null };
}

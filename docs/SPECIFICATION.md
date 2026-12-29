# KronRegistry Open Registry Specification v1.0

**Status:** Stable Draft (`1.0.0`) · **License:** Apache-2.0 · **Governance:** Provider-Neutral Open Standard

This specification defines the normative contracts for any independent **KronRegistry-compatible static component registry**. Implementations conforming to this specification require **zero** mandatory databases, **zero** vendor lock-in, and **zero** runtime dependencies on any specific organization or ecosystem.

---

## 1. Terminology and Conformance Keywords

The key words **MUST**, **MUST NOT**, **REQUIRED**, **SHOULD**, **SHOULD NOT**, and **MAY** in this document are to be interpreted as described in [RFC 2119](https://www.rfc-editor.org/rfc/rfc2119) and [RFC 8174](https://www.rfc-editor.org/rfc/rfc8174).

---

## 2. Architecture Principles

1. **Static-First Universal Fallback:** Every conformant registry **MUST** expose all discovery, index, schema, and canonical manifest artifacts as plain UTF-8 static files over `HTTPS` (or local filesystem / loopback HTTP in development and air-gapped environments). Dynamic HTTP APIs and MCP servers **MAY** be provided as optional stateless wrappers over those static files.
2. **Evidence Over Fabrication:** Component manifests **MUST** represent verifiable metadata backed by primary upstream sources. Unreleased or in-development software **MUST** declare `lifecycle: "in-development"`, `versioning.latest: null`, `distribution.installable: false`, and **MUST NOT** fabricate versions, digests, or security audits.
3. **Declarative, Read-Only Safety:** Manifests, blueprints, projections, and lockfiles are untrusted declarative metadata, never executable scripts. Registries **MUST NOT** embed pipe-to-shell commands (`curl | sh`, `irm | iex`), invisible/bidirectional Unicode spoofing characters, or prompt-injection directives.
4. **Provider Neutrality:** All namespaces (first-party, `io.github.<owner>`, and reverse-DNS `org.example`) **MUST** obey identical validation, freshness, and ranking rules. Ranking algorithms **MUST NOT** award artificial boosts based on vendor or namespace identity.
5. **Byte-for-Byte Determinism:** Generated static projections **MUST** sort keys/collections deterministically and omit wall-clock timestamps so mirrors, diffs, and SHA-256 integrity snapshots are reproducible.

---

## 3. Static URL Surface and Discovery Contract

A conformant registry hosted at `<baseUrl>` (ending with `/`) **MUST** publish:

| Conformance Tier | Relative Path | Media Type | Schema / Contract |
|---|---|---|---|
| **Core (MUST)** | `.well-known/kronregistry.json` | `application/json` | `schemas/v1/discovery.schema.json` |
| **Core (MUST)** | `registry/v1/index.json` | `application/json` | `schemas/v1/index.schema.json` |
| **Core (MUST)** | `registry/v1/search-index.json` | `application/json` | `schemas/v1/search-index.schema.json` |
| **Core (MUST)** | `registry/v1/capabilities.json` | `application/json` | `schemas/v1/capabilities.schema.json` |
| **Core (MUST)** | `registry/v1/categories.json` | `application/json` | `schemas/v1/categories.schema.json` |
| **Core (MUST)** | `registry/v1/compatibility.json` | `application/json` | `schemas/v1/compatibility.schema.json` |
| **Core (MUST)** | `catalog/v1/taxonomy.json` | `application/json` | `schemas/v1/taxonomy.schema.json` |
| **Core (MUST)** | `catalog/v1/components/<namespace>/<name>/manifest.json` | `application/json` | `schemas/v1/component.schema.json` |
| **Core (SHOULD)** | `llms.txt` | `text/plain` | Concise agent root map |
| **Composition (SHOULD)** | `registry/v1/blueprints.json` | `application/json` | `schemas/v1/blueprints.schema.json` |
| **Composition (SHOULD)** | `catalog/v1/blueprints/<namespace>/<name>/blueprint.json` | `application/json` | `schemas/v1/blueprint.schema.json` |
| **Composition (SHOULD)** | `registry/v1/graph.json` | `application/json` | `schemas/v1/graph.schema.json` |
| **Security (SHOULD)** | `registry/v1/snapshot.json` | `application/json` | `schemas/v1/snapshot.schema.json` |
| **Security (SHOULD)** | `registry/v1/revocations.json` | `application/json` | `schemas/v1/revocations.schema.json` |
| **Scale Tier 1 (MAY)** | `registry/v1/shards/manifest.json` | `application/json` | Static inverted/page shards (`>= 500` components) |

All external links inside manifests and blueprints **MUST** use `https://`. Static HTTP endpoints **SHOULD** emit `Access-Control-Allow-Origin: *` and strong `ETag` headers supporting `If-None-Match` (`304 Not Modified`).

---

## 4. Identity, Namespace Ownership & Trust Ladder

### 4.1 Global Component Identifiers

Every component **MUST** have a globally unique identifier `<namespace>/<name>` where:
- `<namespace>` is lowercase reverse-DNS (e.g., `org.example`, `io.github.acme`).
- `<name>` is a lowercase kebab-case slug (`^[a-z0-9]+(?:-[a-z0-9]+)*$`).
- Manifest path parity **MUST** hold: `catalog/v1/components/<namespace>/<name>/manifest.json` matches `manifest.id`, `manifest.namespace`, and `manifest.name`.

### 4.2 Namespace Ownership Rules

- `io.github.<owner>`: `vendor.repository` **MUST** reside under `https://github.com/<owner>/` (case-insensitive).
- Reverse-DNS domain `<tld>.<domain>`: `vendor.url` or at least one `governance.validation.evidence[].url` **MUST** match `<domain>.<tld>` (or a subdomain thereof).
- Optional `governance.validation.ownershipProof` (`github-oidc | dns-txt | well-known | static-host`) **MAY** record an explicit ownership verification target.

### 4.3 Objective Trust Ladder (`L0–L3`)

| Level | Label | Objective Criteria |
|---|---|---|
| **L0** | Declared | Schema-valid metadata without full upstream verification. |
| **L1** | Verified Metadata | `validation.status === "verified"`, approved OSI SPDX license, namespace ownership verified, >= 1 primary evidence record, clean OWASP/anti-prompt-injection lint. |
| **L2** | Cryptographically Pinned | Meets `L1` + `distribution.installable === true` + at least one distribution artifact pinned by full 64-hex `sha256:` or 128-hex `sha512:` digest. |
| **L3** | Audited & Provenance-Attested | Meets `L2` + `governance.security.externalAudit === true` + security advisories/SBOM/SLSA transparency evidence. |

---

## 5. Composition, Knowledge Graph & Reproducible Lockfiles

1. **Capability-Slot Blueprints:** Architectures **MUST** declare functional `requiredCapabilities[]` per slot rather than hardcoding single-vendor lock-in. Any installable component satisfying a slot's capabilities and constraints **MAY** substitute for `defaultBinding`.
2. **Knowledge Graph Projection (`registry/v1/graph.json`):** Typed directed edges (`PROVIDES_CAPABILITY`, `REQUIRES_CAPABILITY`, `DEPENDS_ON`, `COMPATIBLE_WITH`, `INCOMPATIBLE_WITH`, `CAN_SUBSTITUTE`, `INTEGRATES_WITH`, `IMPLEMENTS_STANDARD`, `DISTRIBUTES_ARTIFACT`, `BELONGS_TO_BLUEPRINT`) **MUST** label epistemic provenance (`declared | verified | inferred | unknown`).
3. **Composition Lockfiles (`schemas/v1/lockfile.schema.json`):** Lockfiles **MUST** pin exact resolved versions, ECMA-427 Package URLs (`purl`), honest `digestStatus` (`verified | unverified-for-resolved-version | unknown`), and a deterministic `sha256:` `integrity` hash over the canonical component list. Lockfiles strictly separate planning from provisioning.

---

## 6. Multi-Registry TUF-Lite Federation

Federated clients aggregating multiple independent registries **MUST**:
1. Enforce ascending `priority` resolution (higher-priority registry wins `NAMESPACE_COLLISION`).
2. Enforce `allowedNamespaces` fencing (`NAMESPACE_VIOLATION` quarantine).
3. Verify `summary.id === manifest.id`, JSON Schema validity, SPDX allowlist, namespace ownership, security lint, and freshness (`> 180` days quarantined unless explicitly disabled).
4. Verify `registry/v1/snapshot.json` SHA-256 hashes (and Ed25519 signature when a `publicKeyPem` is configured) and quarantine any component listed in `registry/v1/revocations.json` (`COMPONENT_REVOKED`).
5. Isolate unreachable or malformed sources (`status: "quarantined"`) without disrupting healthy registries.

---

## 7. Conformance Verification

Any registry (local directory or live static HTTPS URL) can verify compliance with this specification using the official zero-dependency Conformance Test Kit:

```bash
npx -y @blandskron/kronregistry conformance --root /path/to/registry --json
npx -y @blandskron/kronregistry conformance --url https://registry.example.org/ --json
```

A registry achieves:
- **`core` conformance** when all `CORE-*` vectors pass.
- **`security` conformance** when all `CORE-*` and `SEC-*` vectors pass.
- **`full` conformance** when all `CORE-*`, `SEC-*`, and `COMP-*` vectors pass.

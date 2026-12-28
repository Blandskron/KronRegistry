# Component Manifest Specification (v1.0.0)

**Schema:** [`schemas/v1/component.schema.json`](../schemas/v1/component.schema.json) (`https://blandskron.github.io/KronRegistry/schemas/v1/component.schema.json`)  
**Sibling Contracts:** [`blueprint.schema.json`](../schemas/v1/blueprint.schema.json) · [`federation.schema.json`](../schemas/v1/federation.schema.json) · [`taxonomy.schema.json`](../schemas/v1/taxonomy.schema.json)  
**Meta-schema:** JSON Schema Draft 2020-12  
**Status:** Normative (v1.x)

---

## 1. File Location and Identity Rules

Every registered component MUST be stored as a single UTF-8 JSON file at:

```text
catalog/v1/components/<namespace>/<name>/manifest.json
```

- `namespace`: Reverse-DNS identifier (`^[a-z0-9]+(?:-[a-z0-9]+)*(?:\.[a-z0-9]+(?:-[a-z0-9]+)*)+$`), e.g. `cl.blandskron`, `org.example`, `io.github.myorg`.
- `name`: Lowercase kebab-case component slug (`^[a-z0-9]+(?:-[a-z0-9]+)*$`), e.g. `kroniam`, `open-cache`.
- `id`: MUST equal `"<namespace>/<name>"`.
- `$schema`: MUST reference `"../../../../../schemas/v1/component.schema.json"` (or its canonical HTTPS URL).

---

## 2. Top-Level Sections

| Field | Required | Purpose |
|---|---|---|
| `$schema` | Yes | JSON Schema pointer for editor and validator binding |
| `schemaVersion` | Yes | Constant `"1.0.0"` identifying the manifest contract version |
| `id`, `namespace`, `name`, `displayName` | Yes | Globally unique machine identifier and human display name |
| `summary`, `description` | Yes | Concise summary (10–200 chars) and full factual overview (20–2000 chars) |
| `category`, `tags`, `componentType`, `lifecycle` | Yes | Classification and maturity state |
| `vendor` | Yes | Publisher/organization identity, official repository URL, and maintainers |
| `capabilities` | Yes | Verifiable functional capability claims mapped to taxonomy IDs |
| `versioning` | Yes | Versioning scheme, latest/latestStable pointers, and published release history |
| `requirements` | Yes | Runtime engines, target platforms, storage options, and resource guidance |
| `dependencies` | Yes | Required component dependencies, optional component dependencies, and external runtime services |
| `compatibility` | Yes | Standalone/ecosystem-independence flags, protocols, standards, tested hosts, verified integrations, and known incompatibilities |
| `distribution` | Yes | Primary distribution channel, `installable` flag, package coordinates (`oci`, `npm`, `pypi`, `github-release`, `docker-compose`, `git-source`, `mcpb`), and hosted `remotes` |
| `interfaces` | Yes | Documentation URLs (`readme`, `llmsTxt`, `agentGuide`, `changelog`, `guides`), machine-readable `apiContracts`, and Agent `skills` |
| `governance` | Yes | SPDX `license`, `security` posture (`externalAudit`, `knownLimitations`), and `validation` status + `evidence` |
| `extensions` | No | Reverse-DNS-keyed custom metadata slots (`<reverse-dns>[/<slug>]`: `{ ... }`) |

---

## 3. Lifecycle and Honesty Contract

Allowed `lifecycle` values: `in-development`, `experimental`, `alpha`, `beta`, `stable`, `deprecated`, `archived`.

The validator enforces strict factual alignment between `lifecycle`, `versioning`, `distribution.installable`, and `governance.validation.status`:

1. **`lifecycle: "stable"`** MUST declare a non-null `versioning.latestStable` matching a `channel: "stable"` non-yanked entry in `versioning.versions`, AND MUST set `distribution.installable: true`.
2. **`lifecycle: "in-development"`** MUST set `versioning.latestStable: null`. When `distribution.installable` is `false`, `governance.validation.status` MUST be `"provisional"` or `"unverified"` (never `"verified"`).
3. **`versioning.versions`** MUST be ordered descending by SemVer 2.0.0 precedence without duplicates. If empty, both `latest` and `latestStable` MUST be `null`.
4. **Package version alignment:** Every package entry declaring a SemVer `version` (other than `"unreleased"`) MUST match a version declared in `versioning.versions`.

---

## 4. Capability Taxonomy and Extensibility

- `category` MUST exist in [`catalog/v1/taxonomy.json`](../catalog/v1/taxonomy.json).
- Each entry in `capabilities[].id` MUST either:
  - Exist in `catalog/v1/taxonomy.json` (preferred for cross-vendor discoverability), OR
  - Use a custom extension prefix `x.<namespace>.<capability>` (accepted with a validation warning to encourage taxonomy governance review).
- Duplicate capability IDs within a single manifest are rejected.

---

## 5. Dependency Graph Rules

- A component MUST NOT reference its own `id` in `dependencies.required`, `dependencies.optional`, `compatibility.integratesWith`, or `compatibility.incompatibleWith`.
- Every `componentId` declared in those fields MUST resolve to an existing manifest in the catalog.
- Required component dependencies (`dependencies.required`) MUST form a Directed Acyclic Graph (cycles fail validation).
- External third-party packages or infrastructure services (e.g., PostgreSQL, `mcp`, `opentelemetry-api`) omit `componentId` and declare `name`, `registryType`, and `versionRange` cleanly without requiring them to be registered in KronRegistry.

---

## 6. Verification Freshness Rules

Every manifest declares `governance.validation.verifiedAt` (`YYYY-MM-DD`) and at least one primary source in `governance.validation.evidence[]`.

| Age of `verifiedAt` | Validation Outcome | Meaning |
|---|---|---|
| `< 0` (future date) | **Error** | Invalid verification date |
| `0 – 90` days | **Pass** | Metadata verification is current |
| `91 – 180` days | **Warning** | Re-verification against upstream sources recommended |
| `> 180` days | **Error** | Stale verification blocks CI quality gate |

Updating `verifiedAt` without inspecting the upstream repository and package registries invalidates this control.

---

## 7. Schema Evolution Policy

- Additive optional fields may be introduced within `schemas/v1/` without breaking existing manifests (`1.x.0`).
- Breaking changes (removing required fields, renaming identifiers, tightening incompatible enums) MUST be released under a new major directory `schemas/v2/` with an ADR entry in [`docs/DECISIONS.md`](DECISIONS.md), while keeping `schemas/v1/` intact for backward compatibility.

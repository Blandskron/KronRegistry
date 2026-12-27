# Research: Registry Contracts and Distribution Mechanisms

**Verified Date:** `2026-12-27`  
**Scope:** Comparative analysis of Docker Hub / OCI Distribution Specification, npm Registry, PyPI Simple Repository API (PEP 503 / PEP 691), and the Model Context Protocol (MCP) Registry to inform KronRegistry's open, static-first architecture without reinventing existing distribution protocols.

---

## 1. Executive Summary

Modern software ecosystems succeed by separating **discovery metadata** from **binary artifact transport**, enforcing **immutable cryptographic addressing**, and keeping **read-heavy discovery cacheable or statically servable**.

KronRegistry does **not** compete with Docker Hub, npm, PyPI, or the MCP Registry. Instead, KronRegistry acts as a **cross-ecosystem, capability-oriented metadata and compatibility layer** that references upstream distributions using their native contracts.

| Registry | Primary Artifact | Discovery Contract | Artifact Integrity | Namespace Model | Static-Hosting Lesson for KronRegistry |
|---|---|---|---|---|---|
| **Docker Hub / OCI** | Multi-arch container images & OCI artifacts | OCI Distribution Spec `/v2/<name>/tags/list` and `/v2/<name>/manifests/<ref>` | Content-addressable SHA-256 digests (`sha256:...`), OCI provenance/SBOM | `<registry>/<org>/<repo>` | Separate mutable tags (`latest`) from immutable SemVer tags/digests; declare target `platforms` (`linux/amd64`, `linux/arm64`). |
| **npm Registry** | JavaScript / TypeScript packages (`.tgz`) | Full packument (`GET /<pkg>`) and abbreviated packument (`Accept: application/vnd.npm.install-v1+json`) | `dist.integrity` (SRI SHA-512) + `dist.shasum` | Unscoped or `@scope/name` | Provide a **two-tier index**: lightweight abbreviated `registry/v1/index.json` + full component `manifest.json` on demand. |
| **PyPI** | Python wheels & sdists (`.whl`, `.tar.gz`) | PEP 503 HTML & PEP 691 JSON Simple Repository API (`application/vnd.pypi.simple.v1+json`), PEP 658 core metadata | Per-file SHA-256 hashes, `yanked` flags | Normalized project names (PEP 503/625) | Proves large-scale discovery works cleanly over **pure static JSON files**; declare explicit runtime bounds (`requires-python`) and multi-package sets. |
| **MCP Registry** | MCP servers (packages & remote endpoints) | Date-versioned `server.json` JSON Schema (`static.modelcontextprotocol.io/schemas/...`) + REST discovery (`/v0.1/servers`) | Delegated to `npm`/`pypi`/`oci`/`mcpb` + publisher namespace verification | Reverse-DNS (`io.github.user/server` or domain reverse-DNS) | Adopt **reverse-DNS IDs**, structured `packages[]` + `remotes[]` with `registryType`/`runtimeHint`, and reverse-DNS extension slots (`extensions`). |

---

## 2. Detailed Contract Breakdown

### 2.1 Docker Hub & OCI Distribution Specification

- **Contract:** Standardized under the Linux Foundation Open Container Initiative (OCI Distribution Spec v1.1 / Docker Registry HTTP API V2).
- **Mechanism:** Token-based Bearer challenge (`401` + `WWW-Authenticate`), followed by pulling a JSON manifest (`GET /v2/<name>/manifests/<tag-or-digest>`) that lists immutable content-addressable blobs (`GET /v2/<name>/blobs/<sha256>`). Image index manifests multiplex architectures (`linux/amd64`, `linux/arm64`).
- **What KronRegistry adopts:**
  - `registryType: "oci"` in `distribution.packages[]` with canonical image `identifier` (`docker.io/blandskron/kroniam`), immutable SemVer `version`, `tags`, `platforms`, optional `digest` (`sha256:...`), and `provenance` notes (e.g., GitHub Actions OIDC attestation / SBOM).
- **What KronRegistry intentionally avoids:** Hosting container blobs or implementing `/v2/` registry auth/push endpoints.

### 2.2 npm Registry

- **Contract:** JSON packuments served per package with HTTP content negotiation (`Accept: application/vnd.npm.install-v1+json` for abbreviated install metadata).
- **Mechanism:** Separates `dist-tags` (`latest`, `alpha`) from the full `versions` map; every version carries `dist.tarball`, `dist.integrity` (Subresource Integrity `sha512-...`), `license` (SPDX), `engines`, and dependency ranges.
- **What KronRegistry adopts:**
  - Two-tier projection model: `registry/v1/index.json` mirrors npm's abbreviated metadata pattern so AI agents can evaluate the entire catalog in one small fetch before reading individual `manifest.json` files.
  - Explicit `versioning.latest` vs `versioning.latestStable` pointers, SemVer 2.0.0 versioning, and SPDX license expressions.
  - `registryType: "npm"` referencing upstream npm packages directly (e.g., `@blandskron/design-system`).

### 2.3 PyPI (PEP 503, PEP 658, PEP 691)

- **Contract:** PEP 691 defines a static-friendly JSON Simple Repository API (`application/vnd.pypi.simple.v1+json`) exposing package file lists, hashes, `requires-python`, and `yanked` markers; PEP 658 exposes static `.metadata` sidecars so resolvers inspect dependencies without downloading wheels.
- **Mechanism:** Every endpoint can be pre-rendered as static JSON files on a CDN with zero application server in the read path.
- **What KronRegistry adopts:**
  - Pure static JSON files deployable to GitHub Pages or any static CDN.
  - Explicit `requirements.runtimes` (e.g., Python `>=3.14`), per-version `yanked` flag support, and multi-package `distribution.packages[]` lists (e.g., Agnara's 7 synchronized PyPI packages).

### 2.4 Model Context Protocol (MCP) Registry

- **Contract:** Official `modelcontextprotocol/registry` publishes JSON Schema-validated `server.json` manifests (e.g., `https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json`) and REST discovery (`GET /v0.1/servers`).
- **Mechanism:**
  - Globally unique reverse-DNS namespacing (`io.github.<owner>/<name>` or verified domain reverse-DNS) ties namespace ownership to DNS/HTTP or GitHub OIDC without a central trademark registry.
  - Separates installable `packages[]` (`registryType`, `identifier`, `version`, `runtimeHint`, `transport`) from hosted `remotes[]` (`url`, `transport`).
  - Provides reverse-DNS `_meta` extension slots so third-party ecosystems attach metadata without breaking core validation.
- **What KronRegistry adopts:**
  - Reverse-DNS component IDs (`<reverse-dns-namespace>/<slug>`, e.g., `cl.blandskron/kroniam`, `org.example/open-cache`) enabling collision-free third-party participation and future Cycle 6 namespace ownership verification.
  - Unified `distribution.packages[]` + `distribution.remotes[]` model with `registryType` and `runtimeHint`.
  - Reverse-DNS-keyed `extensions` object for forward compatibility without vendor coupling.
  - Explicit `interfaces.skills[]` and `interfaces.apiContracts[]` bridging infrastructure catalogs with AI agent ecosystems.

---

## 3. Primary References (`specRefs`)

| Specification | URL | Verified |
|---|---|---|
| OCI Distribution Specification | https://github.com/opencontainers/distribution-spec | `2026-12-27` |
| npm Registry API & Abbreviated Metadata | https://github.com/npm/registry/blob/main/docs/responses/package-metadata.md | `2026-12-27` |
| PyPI PEP 691 — JSON-based Simple API | https://peps.python.org/pep-0691/ | `2026-12-27` |
| PyPI PEP 658 — Serve Distribution Metadata | https://peps.python.org/pep-0658/ | `2026-12-27` |
| MCP Registry & `server.json` Specification | https://github.com/modelcontextprotocol/registry | `2026-12-27` |
| JSON Schema Draft 2020-12 | https://json-schema.org/draft/2020-12/schema | `2026-12-27` |
| RFC 8615 — Well-Known URIs | https://www.rfc-editor.org/rfc/rfc8615 | `2026-12-27` |
| Semantic Versioning 2.0.0 | https://semver.org/spec/v2.0.0.html | `2026-12-27` |
| SPDX License List | https://spdx.org/licenses/ | `2026-12-27` |

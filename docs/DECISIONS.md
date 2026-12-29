# Architectural Decision Records (ADRs)

Single consolidated ledger of durable architectural decisions for **KronRegistry**. Breaking contract revisions or deviations from the zero-server static fallback or zero-dependency engine require appending a new ADR entry here.

| ADR | Title | Status | Date |
|---|---|---|---|
| [ADR-0001](#adr-0001) | Static JSON, JSON Schema, and GitHub Pages Architecture | Accepted | 2026-12-27 |
| [ADR-0002](#adr-0002) | Reverse-DNS Component Identifiers and Per-Component Manifest Layout | Accepted | 2026-12-27 |
| [ADR-0003](#adr-0003) | Zero-Dependency Node.js 24 Validation and Projection Engine | Accepted | 2026-12-27 |
| [ADR-0004](#adr-0004) | Provider-Neutral Manifest Contract and Independence from Kron and KronForge | Accepted | 2026-12-27 |
| [ADR-0005](#adr-0005) | Static Search Index and GitHub Pages Publishing Surface | Accepted | 2026-12-27 |
| [ADR-0006](#adr-0006) | Deterministic SemVer Range Engine, Topological Resolver, and Compatibility Matrix | Accepted | 2026-12-27 |
| [ADR-0007](#adr-0007) | Capability-Slot Blueprints and Bidirectional Independence with KronForge | Accepted | 2026-12-27 |
| [ADR-0008](#adr-0008) | Zero-Dependency Read-Only MCP Server and Portable Agent Skills | Accepted | 2026-12-27 |
| [ADR-0009](#adr-0009) | Federated Static Registries, Namespace Ownership, and Automated Verification | Accepted | 2026-12-27 |
| [ADR-0010](#adr-0010) | Adoption Gate, Static-First Web Portal, Stateless Read-Only API, and Release Monitor | Accepted | 2026-12-27 |
| [ADR-0011](#adr-0011) | Zero-Dependency Programmatic ESM SDK, Unified CLI, and OIDC Multi-Channel Publishing | Accepted | 2026-12-28 |
| [ADR-0012](#adr-0012) | Static Typed Knowledge Graph, Capability-Constraint Composition, Wiring Protocol Verification, and Reproducible PURL Lockfiles | Accepted | 2026-12-29 |

---

<a id="adr-0001"></a>
## ADR-0001: Static JSON, JSON Schema, and GitHub Pages Architecture

- **Status:** Accepted · **Date:** 2026-12-27 · **Owners:** KronRegistry Maintainers

**Context:** KronRegistry serves structured, machine-readable infrastructure metadata to developers and AI coding agents. Introducing a database or always-on backend before adoption exists would create premature cost, security surface, and maintenance overhead.

**Decision:** Adopt a static-first architecture built on canonical JSON files under `catalog/v1/` validated by JSON Schema Draft 2020-12 (`schemas/v1/`), deterministically generated projections under `registry/v1/`, `.well-known/kronregistry.json`, and `llms.txt`, distributed via GitHub Pages (`.nojekyll`) or any static CDN.

**Alternatives considered:** Custom REST API + PostgreSQL from day one (rejected: premature cost/complexity); single hand-edited monolithic `catalog.json` (rejected: merge conflicts and wasted agent token budgets).

**Consequences:** `$0/month` static hosting, full Git audit trail, trivial offline mirroring, and two-tier token-efficient discovery. Write operations happen via Git pull requests, and CI enforces byte-for-byte projection parity.

---

<a id="adr-0002"></a>
## ADR-0002: Reverse-DNS Component Identifiers and Per-Component Manifest Layout

- **Status:** Accepted · **Date:** 2026-12-27 · **Owners:** KronRegistry Maintainers

**Context:** KronRegistry must support arbitrary first-party, community, and federated third-party open-source components without naming collisions or centralized trademark arbitration.

**Decision:** Identify every component as `<reverse-dns-namespace>/<component-slug>` (e.g., `cl.blandskron/kroniam`, `org.keycloak/keycloak`, `io.github.sigstore/cosign`) mapped 1:1 to `catalog/v1/components/<namespace>/<name>/manifest.json`.

**Alternatives considered:** Flat unscoped names (rejected: squatting and federation collisions); GitHub-only identifiers (rejected: couples identity to one code host instead of supporting domain reverse-DNS alongside `io.github.<owner>`).

**Consequences:** Globally unique, collision-free IDs aligned with MCP Registry (`server.json`) and OCI conventions, predictable static URL templates, and clean namespace ownership verification.

---

<a id="adr-0003"></a>
## ADR-0003: Zero-Dependency Node.js 24 Validation and Projection Engine

- **Status:** Accepted · **Date:** 2026-12-27 · **Owners:** KronRegistry Maintainers

**Context:** Validation, SemVer range evaluation, projection building, and automated testing must run identically locally and in CI with minimal supply-chain risk.

**Decision:** Implement all runtime tooling, schemas, resolver, MCP server, HTTP API, SDK, and test suites in standard **Node.js >= 24 ESM** (`node:fs/promises`, `node:http`, `node:test`, `node:assert/strict`) with **zero third-party runtime dependencies**.

**Alternatives considered:** npm-installed `ajv` + external test runner (rejected: transitive dependency trees and install friction); Python + `jsonschema` + `pytest` (rejected: virtualenv setup for JSON tooling).

**Consequences:** Zero-install local execution (`npm run quality` works out of the box across Linux, Windows, and macOS) and minimal supply-chain attack surface. Any new JSON Schema Draft 2020-12 keyword introduced in future schemas must be implemented and tested in `src/schema/validator.mjs`.

---

<a id="adr-0004"></a>
## ADR-0004: Provider-Neutral Manifest Contract and Independence from Kron and KronForge

- **Status:** Accepted · **Date:** 2026-12-27 · **Owners:** KronRegistry Maintainers

**Context:** Coupling schemas, taxonomy, or validation tooling to BLANDSKRON, Kron products, or KronForge would undermine open-source neutrality and prevent third-party organizations from adopting or federating KronRegistry.

**Decision:** Keep `schemas/v1/`, `catalog/v1/taxonomy.json`, `src/`, and `scripts/` completely free of mandatory references to BLANDSKRON, Kron products, or KronForge; require explicit `compatibility.standalone` and `compatibility.ecosystemIndependent` flags; provide reverse-DNS `extensions` slots; and verify independence automatically via third-party fixtures (`tests/registry-builder.test.mjs`, `tests/blueprint-resolver.test.mjs`).

**Alternatives considered:** Embedding KronRegistry inside KronForge (rejected: distinct domains and release lifecycles); hardcoding Kron component enums (rejected: vendor lock-in).

**Consequences:** Any open-source project or organization can register components or host a federated static catalog identically to first-party entries; orchestrator interoperability remains strictly read-only over static HTTPS JSON.

---

<a id="adr-0005"></a>
## ADR-0005: Static Search Index and GitHub Pages Publishing Surface

- **Status:** Accepted · **Date:** 2026-12-27 · **Owners:** KronRegistry Maintainers

**Context:** Consumers need deterministic multi-facet discovery (by capability, category, lifecycle, license, protocol, runtime, distribution, platform, and installability) without hosting a search backend.

**Decision:** Generate deterministic `registry/v1/search-index.json` with normalized lexical tokens and facet counts, query it via `src/application/query-engine.mjs`, and stage **only** the public static surface (`.nojekyll`, `index.html`, `portal/`, `api/`, `llms.txt`, `.well-known/`, `schemas/`, `catalog/`, `registry/`) via `.github/workflows/pages.yml` gated behind `npm run quality` and loopback HTTP smoke tests (`scripts/smoke-site.mjs`).

**Alternatives considered:** Hosted search services like Algolia/Meilisearch (rejected: recurring cost, credentials, breaks offline usage); publishing the raw repo root to Pages (rejected: would expose internal scripts, tests, and `package.json`).

**Consequences:** Instant offline/CDN multi-facet search, enforced public/private surface boundary (`GET /package.json` returns `404`), and verified URL contracts on every deploy.

---

<a id="adr-0006"></a>
## ADR-0006: Deterministic SemVer Range Engine, Topological Resolver, and Compatibility Matrix

- **Status:** Accepted · **Date:** 2026-12-27 · **Owners:** KronRegistry Maintainers

**Context:** Agents and developers must resolve transitive dependencies, evaluate cross-ecosystem SemVer/PEP 440 ranges (e.g., `>=1.0.4,<1.1`, `^2.0.0`), detect conflicts, and intersect container platforms before generating integration code.

**Decision:** Implement a pure zero-dependency SemVer range engine (`src/domain/semver-range.mjs`), a deterministic Kahn topological resolver (`src/application/resolver.mjs`) emitting `resolution-plan.schema.json` plans with structured conflict codes, and a precomputed `registry/v1/compatibility.json` matrix.

**Alternatives considered:** npm `semver` package (rejected: breaks ADR-0003 and lacks comma-separated PEP 440 bounds); full SAT/PubGrub backtracking solver (deferred: unnecessary for shallow single-version catalog graphs).

**Consequences:** Consistent cross-ecosystem version resolution across Python, npm, OCI, and GitHub Releases with zero dependencies and deterministic diagnostics.

---

<a id="adr-0007"></a>
## ADR-0007: Capability-Slot Blueprints and Bidirectional Independence with KronForge

- **Status:** Accepted · **Date:** 2026-12-27 · **Owners:** KronRegistry Maintainers

**Context:** Reference architectures must compose multiple components without hardcoding vendor lock-in or coupling KronRegistry to external orchestrators.

**Decision:** Model blueprints (`schemas/v1/blueprint.schema.json`) around **functional capability slots** (`requiredCapabilities[]`, `acceptedComponentTypes[]`) with verified installable `defaultBinding` entries and full substitution evaluation (`--bind slot=componentId` / `slotOverrides`). Enforce honesty gates (`stable` blueprints require `stable` required bindings; wiring edges explicitly mark `verified: true|false`) and keep orchestrator interoperability strictly declarative over static HTTPS JSON ([AGENT_GUIDE.md](AGENT_GUIDE.md#5-external-orchestrator-interoperability-non-normative)).

**Alternatives considered:** Hardcoded component lists without capability slots (rejected: prevents verifiable provider substitution); direct KronForge package integration (rejected: circular ecosystem lock-in).

**Consequences:** Any conforming first-party or third-party component can satisfy a slot (e.g., `kroniam` ↔ `keycloak`, `qdrant` ↔ `milvus`, `ollama` ↔ `vllm`, `valkey` ↔ `nats-server`) with automated capability and platform verification.

---

<a id="adr-0008"></a>
## ADR-0008: Zero-Dependency Read-Only MCP Server and Portable Agent Skills

- **Status:** Accepted · **Date:** 2026-12-27 · **Owners:** KronRegistry Maintainers

**Context:** External AI coding agents benefit from native structured MCP tools and portable `SKILL.md` instructions while keeping zero third-party runtime dependencies and zero database overhead.

**Decision:** Ship a zero-dependency JSON-RPC 2.0 `stdio` MCP server (`src/mcp/`, `scripts/mcp-server.mjs`, `server.json`) with five read-only, idempotent tools (`search_components`, `get_component`, `list_capabilities`, `resolve_stack`, `list_blueprints`) backed by local projections or SSRF-safe HTTPS static mirrors, alongside three portable Agent Skills (`skills/*/SKILL.md`) validated statically for OWASP and least-privilege conformance (`src/domain/skill-validator.mjs`).

**Alternatives considered:** Adding `@modelcontextprotocol/sdk` (rejected to preserve ADR-0003); always-on hosted remote SSE/HTTP MCP server (rejected: unnecessary hosting cost when `npx` and GHCR stdio cover local and remote static mirrors).

**Consequences:** Native MCP support for Claude Code, Cursor, Codex, and Gemini plus 100% static HTTP/Skill parity for non-MCP agents.

---

<a id="adr-0009"></a>
## ADR-0009: Federated Static Registries, Namespace Ownership, and Automated Verification

- **Status:** Accepted · **Date:** 2026-12-27 · **Owners:** KronRegistry Maintainers

**Context:** Opening KronRegistry to external contributors and federated catalogs requires enforceable defenses against namespace hijacking, non-OSI licenses, malformed digests, and stale metadata.

**Decision:** Implement fault-isolated multi-registry static federation (`schemas/v1/federation.schema.json`, `src/application/federation.mjs`, `examples/federation.example.json`) with priority collision handling, `allowedNamespaces` fencing, subpath-safe SSRF guards, and quarantine; enforce namespace ownership (`cl.blandskron`, `io.github.<owner>`, reverse-DNS domain alignment), OSI SPDX allowlist, and SHA-256/SHA-512 digest verification (`src/domain/verification-rules.mjs`); and run weekly freshness audits (`.github/workflows/freshness-audit.yml`).

**Alternatives considered:** Centralized registration database with OAuth (rejected before adoption gates); unrestricted federation without `allowedNamespaces` (rejected: spoofing risk).

**Consequences:** Third-party projects can contribute via PR or self-host federated static catalogs safely with automated anti-hijacking and freshness enforcement.

---

<a id="adr-0010"></a>
## ADR-0010: Adoption Gate, Static-First Web Portal, Stateless Read-Only API, and Release Monitor

- **Status:** Accepted · **Date:** 2026-12-27 · **Owners:** KronRegistry Maintainers

**Context:** Delivering a human-friendly web catalog explorer, an OpenAPI 3.1.0 HTTP API, and upstream release monitoring must not introduce recurring database or paid cloud hosting costs ahead of measured adoption thresholds.

**Decision:**
1. Ship a zero-CDN, zero-`innerHTML`, WCAG-accessible static Web Catalog Explorer (`index.html`, `portal/`) served directly from GitHub Pages alongside static JSON endpoints.
2. Ship an optional stateless read-only Node.js 24 OpenAPI 3.1.0 HTTP API (`api/v1/openapi.json`, `src/api/http-server.mjs`) with SHA-256 `ETag`/`304`, strict CSP, RFC 9457 errors, and `405` write blocking.
3. Ship an advisory read-only upstream release monitor (`src/application/release-monitor.mjs`, `.github/workflows/upstream-monitor.yml`, `autoMergeAllowed: false`, optional `GITHUB_TOKEN` scoped strictly to `https://api.github.com`) requiring human review before version bumps.
4. Defer managed databases, server-side search indexes, write APIs, and live DNS TXT attestation until the measurable adoption thresholds in [`ROADMAP.md`](../ROADMAP.md) are crossed.

**Alternatives considered:** React/Vite + PostgreSQL + FastAPI stack (rejected: premature infrastructure cost); auto-merging upstream updates (rejected: violates evidence-over-fabrication).

**Consequences:** `$0/month` default hosting on GitHub Pages with full web explorer, OpenAPI contract, and human-reviewed release drift visibility.

---

<a id="adr-0011"></a>
## ADR-0011: Zero-Dependency Programmatic ESM SDK, Unified CLI, and OIDC Multi-Channel Publishing

- **Status:** Accepted · **Date:** 2026-12-28 · **Owners:** KronRegistry Maintainers

**Context:** Publishing `@blandskron/kronregistry` to npm alongside GHCR and the Official MCP Registry unlocks direct consumption via `npx` and Node.js/TypeScript imports, while npm's deprecation of 2FA-bypassing static tokens requires short-lived, provenance-backed OIDC automation.

**Decision:**
1. Export a zero-dependency Node.js >= 24 ESM SDK (`src/index.mjs`, subpaths `./mcp` and `./api`) with bundled TypeScript declarations (`types/index.d.ts`) and unified CLI binaries (`kronregistry`, `kronregistry-mcp`, `kronregistry-api`) over the packaged verified catalog.
2. Automate multi-channel releases in `.github/workflows/publish-mcp.yml` on every `v*` tag using keyless **GitHub Actions OIDC** for GHCR, **npm Trusted Publishing (`--provenance --access public`)**, **Official MCP Registry (`mcp-publisher`, Cosign-verified)**, **GitHub Releases**, and optional Docker Hub mirroring, ordered idempotently so npm publishes before MCP Registry version checks.

**Alternatives considered:** Long-lived classic npm tokens (rejected: deprecated/restricted by npm and unnecessary security risk); publishing only a container image without an npm SDK/CLI (rejected: higher friction for Node.js/TypeScript developers and `npx`-based MCP clients).

**Consequences:** Consumers gain zero-install `npx` tooling and typed programmatic access with verifiable Sigstore provenance (`search.sigstore.dev`) and zero static npm credentials in GitHub Secrets.

---

<a id="adr-0012"></a>
## ADR-0012: Static Typed Knowledge Graph, Capability-Constraint Composition, Wiring Protocol Verification, and Reproducible PURL Lockfiles

- **Status:** Accepted · **Date:** 2026-12-29 · **Owners:** KronRegistry Maintainers

**Context:** Agents need relational discovery (substitutability, standards, artifacts, blueprint membership), functional capability-driven stack synthesis, wiring protocol checks during slot swaps, and reproducible lockfiles pinning versions, ECMA-427 PURLs, and SHA-256/512 digests—without introducing a graph database or coupling KronRegistry to infrastructure execution engines.

**Decision:**
1. Deterministically generate a static typed Knowledge Graph projection (`registry/v1/graph.json`, `schemas/v1/graph.schema.json`) capturing 10 relation types (`PROVIDES_CAPABILITY`, `REQUIRES_CAPABILITY`, `DEPENDS_ON`, `COMPATIBLE_WITH`, `INCOMPATIBLE_WITH`, `CAN_SUBSTITUTE`, `INTEGRATES_WITH`, `IMPLEMENTS_STANDARD`, `DISTRIBUTES_ARTIFACT`, `BELONGS_TO_BLUEPRINT`) with explicit epistemic provenance (`declared | verified | inferred | unknown`).
2. Add capability-constraint composition (`src/application/capability-solver.mjs`, MCP `resolve_capabilities`, CLI `kronregistry compose`) backed by provider-neutral Evidence-Based Ranking.
3. Enrich blueprint evaluation with `compatibleSubstitutes[]` and wiring protocol verification (`WIRING_PROTOCOL_MISMATCH` warning by default, hard conflict under `strictWiring: true`).
4. Introduce a read-only reproducible composition lockfile contract (`schemas/v1/lockfile.schema.json`, `src/application/lockfile.mjs`) emitting ECMA-427 PURLs, verified digests (or explicit `"unknown"` / `"unverified-for-resolved-version"` status), and a deterministic SHA-256 `integrity` hash—strictly separating planning from external provisioning.

**Alternatives considered:** Hosting Neo4j/Memgraph/FalkorDB for component relations (rejected: benchmark proved static JSON is ~52 KB today and sharded static adjacency scales to 1M nodes in 0.004 ms p50 at $0 DB cost); bundling execution hooks inside KronRegistry (rejected: violates read-only discovery boundary).

**Consequences:** Full relational discovery, wiring safety, and reproducible lockfiles operate 100% offline/statically with zero runtime dependencies and zero database infrastructure.

---

<a id="adr-0013"></a>
## ADR-0013: Objective Trust Ladder (L0–L3), Static Security Linting, Advisory OSV Auditing, and TUF-Lite Signed Federation

- **Status:** Accepted · **Date:** 2026-12-29 · **Owners:** KronRegistry Maintainers

**Context:** Registering a component does not make it trustworthy. AI agents consuming third-party or federated registries face indirect prompt injection, Trojan Source invisible/bidirectional Unicode characters, unsafe pipe-to-shell install commands, typosquatting, tampered static mirrors, and stale or revoked packages.

**Decision:**
1. Define a four-level objective Trust Ladder (`L0 Declared` -> `L1 Verified Metadata` -> `L2 Cryptographically Pinned` -> `L3 Audited & Provenance-Attested`) in `src/domain/security-linter.mjs` alongside optional `ownershipProof` declarations (`github-oidc | dns-txt | well-known | static-host`).
2. Enforce static security lint gates inside both `validateRegistry` and `loadFederatedCatalog`: Trojan Source / invisible Unicode detection, indirect prompt-injection phrase blocking, OWASP `installCommand` safety (forbidding `curl|sh`, `irm|iex`, `base64 -d|sh`, `eval`, cleartext `http://`, and mutable `:latest` tags on `stable` components), and cross-namespace Damerau-Levenshtein typosquatting warnings.
3. Add a read-only advisory OSV.dev PURL vulnerability auditor (`src/application/osv-auditor.mjs`, `kronregistry osv-audit`, weekly GitHub Action `.github/workflows/osv-audit.yml`) with `autoMergeAllowed: false`, and extend `release-monitor.mjs` to natively probe `quay.io` and `ghcr.io` OCI repositories with bounded timeouts.
4. Adopt a TUF-lite static integrity protocol (`registry/v1/snapshot.json`, `registry/v1/revocations.json`, optional Node.js native Ed25519 signatures) verified in `loadFederatedCatalog` alongside bounded concurrency, byte caps, `ETag`/`304` conditional caching, `summary.id === manifest.id` parity, remote freshness checks, federated blueprints, and an air-gapped `kronregistry mirror` bundler.

**Alternatives considered:** Running a centralized certificate authority or third-party TUF daemon (rejected: adds operational complexity and server state; deterministic static SHA-256 snapshots with optional Ed25519 signatures work over plain HTTPS/GitHub Pages and air-gapped directories with zero dependencies).

**Consequences:** Both local catalogs and decentralized third-party federations gain tamper-evident integrity, prompt-injection defense, revocation quarantine, and offline mirroring without sacrificing static-first zero-dependency simplicity.

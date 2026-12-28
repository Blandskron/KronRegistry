# Changelog

All notable changes to **KronRegistry** are documented in this file.

This project follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and [Semantic Versioning](https://semver.org/).

## [0.7.0] - 2026-12-27 (Cycle 7 — Static-First Web Portal, Read-Only OpenAPI 3.1.0 API & Upstream Release Monitor)

### Added

- **Adoption Gate Assessment & ADR:** Recorded baseline adoption metrics and zero-always-on-cost scoping in [docs/ADOPTION_GATE_ASSESSMENT.md](docs/ADOPTION_GATE_ASSESSMENT.md) and [ADR-0010](docs/adr/ADR-0010-cycle-7-adoption-gate-static-portal-and-readonly-api.md).
- **Accessible Static-First Web Catalog Explorer (`index.html`, `portal/styles.css`, `portal/app.js`):** Zero-dependency, zero-CDN, zero-`innerHTML` browser explorer supporting light/dark mode, keyboard ARIA tabs, `<dialog>` manifest/blueprint inspector, multi-facet filtering, compatibility matrix, and `<noscript>` static fallback; staged automatically in `.github/workflows/pages.yml` and verified in `npm run smoke`.
- **Stateless Read-Only HTTP API & OpenAPI 3.1.0 (`api/v1/openapi.json`, `src/api/http-server.mjs`, `scripts/api-server.mjs`):** Exposes `/api/v1/{health,openapi.json,discovery,components,capabilities,categories,compatibility,resolve,blueprints}` with SHA-256 `ETag`/`304 Not Modified`, `Cache-Control`, strict CSP security headers, RFC 9457 Problem Details errors, `405` write blocking, and 100% static JSON fallback parity.
- **Human-Reviewed Upstream Release Monitor (`src/application/release-monitor.mjs`, `scripts/check-upstream.mjs`, `.github/workflows/upstream-monitor.yml`):** Probes upstream Docker Hub/OCI, PyPI, npm, and GitHub Releases in read-only advisory mode (`autoMergeAllowed: false`) for human maintainer review.
- **Operations Runbook & Tests:** Added [docs/OPERATIONS.md](docs/OPERATIONS.md), `tests/http-api.test.mjs`, `tests/portal-accessibility.test.mjs`, and `tests/release-monitor.test.mjs`.

## [0.6.0] - 2026-12-27 (Cycle 6 — Third-Party Federation, Governance & Automated Verification)

### Added

- **Federation Contract & Fault-Isolated Loader (`schemas/v1/federation.schema.json`, `src/application/federation.mjs`, `scripts/federate.mjs`):** Aggregates independent KronRegistry-compatible static catalogs discovered via `/.well-known/kronregistry.json` with ascending priority collision resolution, strict `allowedNamespaces` fencing, full remote schema validation, SSRF origin guards, and fault quarantine.
- **Namespace Ownership, SPDX Allowlist & Provenance Verification (`src/domain/verification-rules.mjs`, `scripts/verify-submission.mjs`):** Automatically enforces reserved official namespaces (`cl.blandskron`), GitHub owner parity (`io.github.<owner>`), domain reverse-DNS host matching, OSI-approved SPDX license allowlists, and exact SHA-256/SHA-512 digest lengths inside `npm run validate -- --strict`.
- **Freshness Auditor & Scheduled Workflow (`src/application/freshness-auditor.mjs`, `scripts/freshness-report.mjs`, `.github/workflows/freshness-audit.yml`):** Weekly scheduled freshness audit publishing Markdown step summaries with optional `--check-urls` upstream reachability checks.
- **Governance, Federation, Trial & ADR Docs:** Added [docs/FEDERATION.md](docs/FEDERATION.md), [docs/GOVERNANCE.md](docs/GOVERNANCE.md), [docs/THIRD_PARTY_TRIAL.md](docs/THIRD_PARTY_TRIAL.md), [ADR-0009](docs/adr/ADR-0009-federation-and-namespace-verification.md), `tests/verification-rules.test.mjs`, and `tests/federation.test.mjs`.

## [0.5.0] - 2026-12-27 (Cycle 5 — Read-Only MCP Server & Portable Agent Skills)

### Added

- **Read-Only MCP Server (`src/mcp/`, `scripts/mcp-server.mjs`):** Zero-dependency JSON-RPC 2.0 `stdio` MCP server exposing five read-only, idempotent tools (`search_components`, `get_component`, `list_capabilities`, `resolve_stack`, `list_blueprints`) backed by either offline local projections (`--root`) or SSRF-safe remote static HTTPS mirrors (`--remote`).
- **MCP Registry Manifest (`server.json`):** Standard `server.json` descriptor aligned with `https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json`.
- **Portable Agent Skills (`skills/*/SKILL.md`):** Shipped `discover-components`, `evaluate-stack`, and `author-manifest` conforming to the open Agent Skills format, validated automatically in `npm run validate -- --strict` via `src/domain/skill-validator.mjs` (front matter, 500-line limit, least-privilege `allowed-tools`, and OWASP remote-script execution prevention).
- **Documentation, ADR & Tests:** Added [docs/MCP_SERVER.md](docs/MCP_SERVER.md), [ADR-0008](docs/adr/ADR-0008-readonly-mcp-server-and-agent-skills.md), `tests/skills-conformance.test.mjs`, and `tests/mcp-server.test.mjs`.

## [0.4.0] - 2026-12-27 (Cycle 4 — Reusable Application Blueprints & KronForge Interoperability)

### Added

- **Blueprint Contracts (`schemas/v1/blueprint.schema.json`, `schemas/v1/blueprints.schema.json`):** Capability-slot application blueprint specification supporting provider-neutral slot overrides, wiring topology, security prerequisites, and verified default bindings.
- **Verified Initial Blueprints (`catalog/v1/blueprints/cl.blandskron/`):**
  - `cl.blandskron/authenticated-rag-service` (`beta`, `1.0.0`, slots `identity-provider` + `knowledge-retrieval`, verified `KronRAG` ↔ `KronIAM` wiring).
  - `cl.blandskron/dual-surface-capability-service` (`stable`, `1.0.0`, required `capability-runtime` slot + optional `identity-provider` and `ui-primitives` slots).
- **Blueprint Validation, Substitution Engine & CLI (`src/domain/blueprint-rules.mjs`, `src/application/blueprint-resolver.mjs`, `scripts/blueprint.mjs`):** Validates slot capability conformance, maturity/installability honesty, and full Cycle 3 resolution; supports swapping any slot with a conforming third-party component via `--bind slot=componentId`.
- **Static Projection & Smoke Coverage:** Deterministically generates `registry/v1/blueprints.json`, exposes blueprint URLs in `.well-known/kronregistry.json` and `llms.txt`, and verifies blueprint endpoints in `npm run smoke` (27 static HTTP endpoints).
- **KronForge Interoperability & ADR:** Added non-normative [docs/KRONFORGE_INTEGRATION.md](docs/KRONFORGE_INTEGRATION.md), [ADR-0007](docs/adr/ADR-0007-capability-slot-blueprints-and-kronforge-boundary.md), `.gitattributes` (LF enforcement), and Cycle 4 test suites (`tests/blueprint-rules.test.mjs`, `tests/blueprint-resolver.test.mjs`).

## [0.3.0] - 2026-12-27 (Cycle 3 — Dependency & Compatibility Resolution)

### Added

- **SemVer Range Engine (`src/domain/semver-range.mjs`):** Zero-dependency parser and evaluator supporting exact matches (`=`, `==`), inequality (`!=`), comparison bounds including partial minor bounds (`>=1.0.4,<1.1`), caret (`^`), tilde (`~`), wildcards (`*`, `1.x`), AND/OR composition, safe prerelease matching, and `maxSatisfying`.
- **Dependency & Compatibility Resolver (`src/application/resolver.mjs`, `scripts/resolve.mjs`):** Computes deterministic topological install plans, multi-constraint version satisfaction, optional integration suggestions (`--include-optional`), aggregated runtime requirements & services, container platform architecture intersections, and structured conflict/warning diagnostics (`--strict-installable`, `--json`).
- **Static Compatibility Matrix & Schemas:** Added `registry/v1/compatibility.json`, `schemas/v1/compatibility.schema.json`, and `schemas/v1/resolution-plan.schema.json`, validated automatically in `npm run validate`.
- **Semantic Rule Enhancement:** `src/domain/rules.mjs` now validates SemVer range syntax on all `componentId` dependencies.
- **ADR & Tests:** Added [ADR-0006](docs/adr/ADR-0006-dependency-and-compatibility-resolution.md), `tests/semver-range.test.mjs`, and `tests/resolver.test.mjs`.

## [0.2.0] - 2026-12-27 (Cycle 2 — Static Publishing, Search & Discovery)

### Added

- **Static Search Index & Schema:** Deterministically generated `registry/v1/search-index.json` with normalized search tokens and 8 facet buckets, validated by `schemas/v1/search-index.schema.json`.
- **Multi-Facet Query Engine & CLI (`src/application/query-engine.mjs`, `scripts/search.mjs`):** Zero-dependency filtering by text, category, capability (AND semantics), lifecycle, license, protocol, runtime, distribution type, platform, and installable/standalone flags with deterministic ranking and `--json` output.
- **Static HTTP Smoke Verification (`src/application/smoke-checker.mjs`, `scripts/smoke-site.mjs`):** Ephemeral loopback HTTP verifier checking `200 OK`, CORS, `Content-Type`, JSON parseability, link integrity across all 22 published static endpoints, and `404` blocking of non-public files.
- **GitHub Pages Deployment Workflow (`.github/workflows/pages.yml`):** SHA-pinned static staging and Pages publishing gated behind `npm run quality`.
- **ADR & Tests:** Added [ADR-0005](docs/adr/ADR-0005-static-search-index-and-pages-publishing.md), `tests/query-engine.test.mjs`, and `tests/smoke-site.test.mjs`.

## [0.1.0] - 2026-12-27 (Cycle 1 Foundation)

### Added

- **Static Registry Architecture:** JSON + JSON Schema Draft 2020-12 + GitHub Pages-compatible layout (`.nojekyll`, `.well-known/kronregistry.json`, `schemas/v1/`, `catalog/v1/`, `registry/v1/`, `llms.txt`).
- **Normative Schemas (`schemas/v1/`):**
  - `component.schema.json` (v1.0.0) covering identity, category, capabilities, versions, requirements, dependencies, compatibility, distribution, interfaces (docs, API contracts, Agent Skills), governance (license, security, validation), and reverse-DNS `extensions`.
  - `taxonomy.schema.json`, `index.schema.json`, and `discovery.schema.json`.
- **Controlled Taxonomy (`catalog/v1/taxonomy.json`):** 10 provider-neutral categories and 25 standardized functional capability identifiers.
- **Verified Initial Catalog (`catalog/v1/components/cl.blandskron/`):**
  - `cl.blandskron/kroniam` (`stable`, `1.1.0`, Docker Hub OCI + Compose + OpenAPI 3.1.0)
  - `cl.blandskron/agnara` (`stable`, `1.0.4`, 7 PyPI distributions + 2 Agent Skills)
  - `cl.blandskron/kronrag` (`beta`, `0.2.0`, Docker Hub OCI + PostgreSQL/pgvector + OpenAPI 3.1.0)
  - `cl.blandskron/krondesignsystem` (`alpha`, `0.1.0-alpha.1`, npm + static ZIP + 12 Agent Skills)
  - `cl.blandskron/kronllm` (`in-development`, unreleased E0 foundation, `installable: false`)
  - `cl.blandskron/kronmcp` (`in-development`, unreleased E1 core, `installable: false`, required dependency `cl.blandskron/agnara >=1.0.4,<1.1`)
- **Zero-Dependency Validation & Build Engine (`src/`, `scripts/`):** Pure JSON Schema Draft 2020-12 validator, SemVer 2.0.0 parser/comparator, modular semantic rules (path parity, taxonomy alignment, versioning honesty, freshness thresholds, dependency cycle detection), and deterministic static projection builder.
- **Automated Tests & CI:** 18 unit and integration tests (`tests/*.test.mjs`) and cross-platform GitHub Actions workflow (`.github/workflows/ci.yml` on Linux, Windows, macOS with SHA-pinned actions).
- **Public Documentation & Planning:** `README.md`, `AGENTS.md`, `CONTRIBUTING.md`, `SECURITY.md`, 7-cycle `ROADMAP.md`, `docs/ARCHITECTURE.md`, `docs/MANIFEST_SPEC.md`, `docs/AGENT_GUIDE.md`, `docs/research/REGISTRY_CONTRACTS.md`, and ADRs 0001–0004.

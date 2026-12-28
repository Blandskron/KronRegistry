# KronRegistry Roadmap

KronRegistry evolves through seven incremental cycles. Each cycle delivers a verifiable, standalone capability increment and acts as an explicit approval gate before advancing.

> **Governance Rule:** **Cycles 1 through 7** are completed and verified (`v0.7.0`). Cycle 7 was scoped under zero-always-on-cost static-first constraints per [`docs/ADOPTION_GATE_ASSESSMENT.md`](docs/ADOPTION_GATE_ASSESSMENT.md) and [`ADR-0010`](docs/adr/ADR-0010-cycle-7-adoption-gate-static-portal-and-readonly-api.md); dynamic databases remain deferred until real adoption thresholds are crossed.

```mermaid
flowchart LR
  C1["Cycle 1: Architecture, Schemas & Initial Catalog"] --> C2["Cycle 2: Static Publishing & Discovery"]
  C2 --> C3["Cycle 3: Dependency & Compatibility Resolution"]
  C3 --> C4["Cycle 4: Blueprints & KronForge Integration"]
  C2 --> C5["Cycle 5: MCP Server & External Agent Skills"]
  C3 --> C5
  C3 --> C6["Cycle 6: Third-Party Registries & Verification"]
  C5 --> C6
  C6 --> C7["Cycle 7: API, Web Portal & Advanced Services (Adoption-Gated)"]
```

| Cycle | Focus | Status |
|---|---|---|
| [Cycle 1](#cycle-1-architecture-specification-schemas-and-initial-catalog) | Architecture, specification, schemas, and initial catalog | **Completed** |
| [Cycle 2](#cycle-2-static-publishing-search-and-component-discovery) | Static publishing, search, and component discovery | **Completed** |
| [Cycle 3](#cycle-3-dependency-and-compatibility-resolution) | Dependency and compatibility resolution | **Completed** |
| [Cycle 4](#cycle-4-reusable-application-blueprints-and-kronforge-integration) | Reusable application blueprints and KronForge integration | **Completed** |
| [Cycle 5](#cycle-5-mcp-server-and-skills-for-external-agents) | MCP server and skills for external agents | **Completed** |
| [Cycle 6](#cycle-6-third-party-registries-contributions-and-component-verification) | Third-party registries, contributions, and component verification | **Completed** |
| [Cycle 7](#cycle-7-api-web-portal-and-advanced-services-adoption-gated) | API, web portal, and advanced services (adoption-gated) | **Completed** (static-first v0.7.0) |

---

## Cycle 1: Architecture, Specification, Schemas, and Initial Catalog

**Status:** Completed (v0.1.0 foundation)

### Objectives

- Establish a static, zero-database, zero-server registry architecture grounded in open standards (JSON Schema Draft 2020-12, OCI/Docker Hub, npm packuments, PyPI PEP 691, and MCP Registry contracts).
- Define a versioned, provider-neutral component manifest contract (`v1`) independent of KronForge and the Kron ecosystem.
- Seed the initial verified catalog covering KronIAM, KronLLM, KronRAG, KronMCP, Agnara, and KronDesignSystem with zero fabricated versions, capabilities, or compatibilities.
- Implement automated schema validation, semantic rules, deterministic static projections, tests, CI, and developer/agent documentation.

### Deliverables

- Comparative contract research in [`docs/research/REGISTRY_CONTRACTS.md`](docs/research/REGISTRY_CONTRACTS.md).
- JSON Schema Draft 2020-12 contracts in [`schemas/v1/`](schemas/v1/) (`component.schema.json`, `taxonomy.schema.json`, `index.schema.json`, `discovery.schema.json`).
- Controlled taxonomy in [`catalog/v1/taxonomy.json`](catalog/v1/taxonomy.json) and six verified manifests under [`catalog/v1/components/cl.blandskron/`](catalog/v1/components/cl.blandskron/).
- Deterministically generated static projections: [`registry/v1/index.json`](registry/v1/index.json), [`registry/v1/capabilities.json`](registry/v1/capabilities.json), [`registry/v1/categories.json`](registry/v1/categories.json), [`.well-known/kronregistry.json`](.well-known/kronregistry.json), and [`llms.txt`](llms.txt).
- Zero-dependency Node.js 24 SOLID validation and projection engine (`src/`, `scripts/build.mjs`, `scripts/validate.mjs`).
- Automated test suite (`tests/*.test.mjs`) and cross-platform GitHub Actions CI (`.github/workflows/ci.yml`).
- Public documentation (`README.md`, `AGENTS.md`, `CONTRIBUTING.md`, `SECURITY.md`, `CHANGELOG.md`, `docs/ARCHITECTURE.md`, `docs/MANIFEST_SPEC.md`, `docs/AGENT_GUIDE.md`, and ADRs 0001–0004).

### Dependencies

- None (foundational cycle).

### Tests

- JSON Schema 2020-12 validator unit tests (`tests/schema-validator.test.mjs`).
- SemVer 2.0.0 parsing and precedence tests (`tests/semver.test.mjs`).
- Semantic domain rule tests covering path parity, taxonomy alignment, versioning honesty, freshness thresholds, and dependency cycle detection (`tests/domain-rules.test.mjs`).
- Determinism, projection parity drift, and non-Kron third-party catalog fixture tests (`tests/registry-builder.test.mjs`).
- End-to-end live catalog and `--json --strict` CLI integration tests (`tests/catalog-integration.test.mjs`).

### Acceptance Criteria

- All six initial manifests validate strictly against `component.schema.json` and semantic rules with zero errors and zero warnings.
- Every declared version, capability, distribution, and integration matches verified primary sources; unreleased projects (`KronLLM`, `KronMCP`) are explicitly flagged `in-development` and `installable: false`.
- A standalone third-party fixture with zero Kron references builds and validates cleanly.
- `npm run build` followed by `npm run validate -- --strict` and `npm test` succeeds across Linux, Windows, and macOS.

### Definition of Done

- All Cycle 1 deliverables committed or staged cleanly without modifying external repositories or publishing releases.
- Full quality gate (`npm run quality`) passes with 100% test pass rate and zero projection drift.
- Technical decisions, limitations, and next-cycle roadmap documented for maintainer review.

---

## Cycle 2: Static Publishing, Search, and Component Discovery

**Status:** Completed (v0.2.0)

### Objectives

- Activate automated static publishing to GitHub Pages with clean CORS-friendly JSON serving, HTTP caching guidance, and smoke verification.
- Add deterministic static search indexes and a zero-dependency client/CLI query layer so developers and AI agents can filter components by capability, category, lifecycle, license, runtime, distribution type, and standalone/installable flags.

### Deliverables

- GitHub Actions Pages deployment workflow (`.github/workflows/pages.yml`) publishing validated static artifacts with smoke checks on live/staged HTTP routes.
- Static search index projection (`registry/v1/search-index.json`) with normalized tokens, capability facets, protocol facets, and runtime facets + its JSON Schema (`schemas/v1/search-index.schema.json`).
- Zero-dependency query module (`src/application/query-engine.mjs`) and CLI command (`scripts/search.mjs` / `npm run search`) supporting structured JSON output (`--capability`, `--category`, `--installable`, `--protocol`, `--license`, `--runtime`, `--json`).
- Static HTTP smoke-test script verifying `200 OK`, `Content-Type`, JSON parseability, and link integrity across `.well-known/kronregistry.json`, `llms.txt`, `schemas/v1/*`, `registry/v1/*`, and all `manifest.json` endpoints.
- ADR documenting static search indexing trade-offs and URL stability guarantees.

### Dependencies

- Cycle 1 completed and approved.

### Tests

- Unit tests for multi-facet filtering, ranking determinism, negative queries, and edge cases (unreleased vs installable filtering).
- Local HTTP static server smoke tests validating every published JSON/schema/manifest URL and relative reference.
- CI integration verifying smoke tests pass before any Pages artifact upload.

### Acceptance Criteria

- Static HTTP smoke test serves all discovery, schema, index, search, and component manifest URLs cleanly with zero broken links.
- Agents and CLI users can resolve capability-based queries (e.g., "installable components providing `identity.oidc.provider` under `Apache-2.0`") deterministically in JSON format.
- Search index stays deterministic and fails CI on parity drift.

### Definition of Done

- Pages deployment workflow ready (deployment triggered only after maintainer enablement).
- All Cycle 1 + Cycle 2 unit, integration, and HTTP smoke tests pass in CI.
- `docs/AGENT_GUIDE.md`, `docs/ARCHITECTURE.md`, and `CHANGELOG.md` updated with discovery and search contracts.

---

## Cycle 3: Dependency and Compatibility Resolution

**Status:** Completed (v0.3.0)

### Objectives

- Enable deterministic graph resolution for component dependencies, runtime services, and compatibility constraints so developers and AI agents can compute valid, conflict-free component stacks before generating code or deployment manifests.

### Deliverables

- Formal SemVer range & constraint evaluator (`src/domain/semver-range.mjs`) supporting caret, tilde, comparator bounds (`>=`, `<`, `==`), and compound ranges (`>=1.0.4,<1.1`).
- Dependency and compatibility resolver (`src/application/resolver.mjs`) computing:
  - Transitive required component graphs (topologically ordered install plan).
  - Optional integration suggestions (e.g., `KronRAG` + optional `KronIAM`).
  - Shared runtime service requirements (e.g., PostgreSQL/pgvector, Python runtime bounds, platform architecture intersection `linux/amd64`, `linux/arm64`).
  - Explicit conflict diagnostics (`incompatibleWith`, unsatisfiable version ranges, platform mismatches, non-installable component warnings).
- CLI command (`scripts/resolve.mjs`) outputting human-readable and machine-readable (`--json`) resolution plans.
- Compatibility matrix projection (`registry/v1/compatibility.json`) derived deterministically from manifests.

### Dependencies

- Cycle 1 (manifest dependency/compatibility schema) and Cycle 2 (discovery/query layer).

### Tests

- Unit tests for SemVer range satisfaction, intersection, and conflict reporting.
- Graph resolver tests covering transitive chains, diamond dependencies, version conflicts, `incompatibleWith` detection, platform intersections, and non-installable target rejection/warnings.
- Real catalog resolution tests (e.g., resolving `cl.blandskron/kronmcp` surfaces required `cl.blandskron/agnara` `>=1.0.4,<1.1` satisfied by `1.0.4`, and flags `kronmcp` as `in-development` / not installable).

### Acceptance Criteria

- Resolver deterministically produces a valid topological install plan or structured, actionable conflict diagnostics for any component set.
- Zero false positives on valid optional integrations; 100% detection of version range violations and explicit incompatibilities.

### Definition of Done

- All resolver unit, property/edge-case, and catalog integration tests pass in CI.
- Resolution JSON output contract documented with JSON Schema (`schemas/v1/resolution-plan.schema.json`).
- Updated `docs/ARCHITECTURE.md`, `docs/AGENT_GUIDE.md`, and `CHANGELOG.md`.

---

## Cycle 4: Reusable Application Blueprints and KronForge Integration

**Status:** Completed (v0.4.0)

### Objectives

- Introduce versioned, declarative **Application Blueprints** composing multiple registry components into repeatable reference architectures (e.g., "Authenticated RAG Service" or "HTTP + MCP Capability Service") without hardcoding vendor lock-in.
- Define a loose, contract-based integration between KronRegistry and [KronForge](https://github.com/Blandskron/KronForge) while keeping both repositories strictly independent.

### Deliverables

- Blueprint JSON Schema (`schemas/v1/blueprint.schema.json`) defining slots by **capability requirements** (so any conforming provider component can satisfy a slot, not only Kron components), default verified bindings, wiring notes, and security prerequisites.
- Initial verified blueprints under `catalog/v1/blueprints/` (only referencing installable, verified components).
- Blueprint validator and static projection (`registry/v1/blueprints.json`) integrated into `npm run build` and `npm run validate`.
- Non-normative interoperability specification (`docs/KRONFORGE_INTEGRATION.md`) detailing how KronForge packs/workflows can consume KronRegistry's static JSON endpoints by URL without creating a build-time or runtime dependency in either direction.
- ADR recording the capability-slot blueprint model and bidirectional independence boundary with KronForge.

### Dependencies

- Cycle 3 (dependency and compatibility resolver validates blueprint bindings).

### Tests

- Blueprint schema validation tests (valid blueprints, missing slot capabilities, incompatible component bindings, referencing non-installable components in production blueprints).
- End-to-end resolver tests verifying every blueprint resolves with zero conflicts.
- Independence test verifying KronRegistry passes all quality gates without KronForge present.

### Acceptance Criteria

- Every blueprint validates against `blueprint.schema.json`, satisfies all capability slots, and resolves cleanly through the Cycle 3 resolver.
- Swapping a Kron component in a blueprint slot for a conforming third-party component validates cleanly in fixture tests.

### Definition of Done

- Blueprint schemas, initial blueprints, validator rules, tests, and KronForge interoperability docs pass full CI.
- Maintainer review confirms zero hard coupling between KronRegistry and KronForge.

---

## Cycle 5: MCP Server and Skills for External Agents

**Status:** Completed (v0.5.0)

### Objectives

- Provide native Model Context Protocol (MCP) read-only access and portable Agent Skills (`SKILL.md`) so external AI agents (Codex, Claude Code, Gemini, Cursor, and custom orchestrators) can query, compare, and resolve KronRegistry components natively.

### Deliverables

- Portable Agent Skills (`skills/*/SKILL.md` conforming to the open Agent Skills specification) for:
  - Discovering and selecting infrastructure components from KronRegistry.
  - Evaluating security limits, maturity, and dependency compatibility before integration.
  - Authoring and validating a new KronRegistry component manifest.
- Read-only MCP Server package/adapter (consuming static JSON projections from local mirror or remote GitHub Pages URL) exposing structured tools (`search_components`, `get_component`, `list_capabilities`, `resolve_stack`, `list_blueprints`) with strict output schemas and no write/execution side effects.
- MCP Registry `server.json` manifest documenting KronRegistry's own MCP server for upstream MCP Registry discoverability.
- Security review checklist verifying OWASP Agentic Skills compliance and untrusted-data boundaries.

### Dependencies

- Cycle 2 (search engine), Cycle 3 (resolver), and Cycle 4 (blueprints).

### Tests

- Agent Skills conformance tests (front matter schema, line limits, zero remote instruction execution at runtime).
- MCP protocol contract tests covering tool schemas, read-only annotations, deterministic responses, invalid input errors, and offline/local projection loading.
- Cross-client smoke test documentation for at least two distinct MCP/agent clients.

### Acceptance Criteria

- MCP server answers discovery, manifest lookup, and stack resolution queries using only static registry projections with zero database dependency.
- All shipped skills pass static conformance checks and require zero outbound remote instruction fetching.

### Definition of Done

- MCP server and skills pass automated conformance, contract, and security tests in CI.
- Documentation covers both MCP tool usage and fallback static HTTP/JSON consumption for non-MCP agents.

---

## Cycle 6: Third-Party Registries, Contributions, and Component Verification

**Status:** Completed (v0.6.0)

### Objectives

- Open KronRegistry to external open-source maintainers and federated third-party registries with transparent governance, namespace ownership verification, automated link/provenance checks, and clear trust tiers.

### Deliverables

- Federation specification (`schemas/v1/federation.schema.json` and `docs/FEDERATION.md`) enabling organizations to host independent KronRegistry-compatible static catalogs (`/.well-known/kronregistry.json`) and optionally aggregate them safely.
- Namespace ownership verification policy (reverse-DNS domain verification or GitHub OIDC/repository ownership rules, inspired by MCP Registry).
- Automated PR verification checks for community/third-party submissions:
  - Upstream URL reachability check (optional/scheduled workflow, never breaking offline unit tests).
  - License SPDX allowlist verification and provenance digest checks.
  - Automated staleness/freshness reporting workflow (scheduled weekly check flagging manifests nearing 90/180-day review thresholds).
- Trust-tier governance policy (`official`, `community`, `third-party`) and deprecation/yanking lifecycle workflow in `docs/GOVERNANCE.md`.

### Dependencies

- Cycles 1–5 (stable schemas, resolver, and agent surfaces).

### Tests

- Multi-registry federation loader tests (namespaced collision handling, invalid remote manifest isolation, strict untrusted-input rejection).
- Automated contribution validation tests covering third-party PR scenarios (valid submission, namespace hijacking attempt, invalid SPDX license, stale verification date, broken evidence claims).

### Acceptance Criteria

- An independent third-party catalog hosted at a separate URL can be discovered via `/.well-known/kronregistry.json` and validated against KronRegistry v1 schemas without modifying core code.
- Community submission checks deterministically enforce namespace rules, license compliance, and evidence requirements.

### Definition of Done

- Federation spec, governance docs, scheduled freshness workflow, and automated verification tests pass CI.
- At least one end-to-end third-party submission trial is documented with reproducible evidence.

---

## Cycle 7: API, Web Portal, and Advanced Services (Adoption-Gated)

**Status:** Completed (v0.7.0 — static-first zero-cost scope per [Adoption Gate Assessment](docs/ADOPTION_GATE_ASSESSMENT.md) and [ADR-0010](docs/adr/ADR-0010-cycle-7-adoption-gate-static-portal-and-readonly-api.md))

### Objectives

- Introduce a dynamic read/search API, interactive web portal, and advanced registry services (telemetry-free adoption insights, automated upstream release tracking, webhook notifications) **only when** catalog scale and external adoption justify moving beyond pure static hosting.

### Deliverables

- Adoption trigger criteria assessment document verifying catalog size, external contributor volume, and query latency needs before committing to server infrastructure.
- Accessible, static-first or progressively enhanced web catalog explorer (consuming `registry/v1/*` and `schemas/v1/*`, adhering to WCAG accessibility guidelines).
- Optional read-only HTTP API specification (OpenAPI 3.1.0) maintaining strict backward compatibility with Cycle 1–6 static JSON contracts.
- Optional automated upstream release monitor (opening review PRs when tracked OCI/npm/PyPI/GitHub releases publish new versions — always human-reviewed, never auto-merged blindly).

### Dependencies

- Cycle 6 completed AND explicit adoption gate approval from maintainers.

### Tests

- API contract conformance tests guaranteeing parity with static JSON schemas.
- Automated accessibility (WCAG/axe), keyboard navigation, and responsive UI checks for any web portal.
- Load and cache-control validation tests for hosted API endpoints.

### Acceptance Criteria

- Static JSON consumption (`/.well-known/kronregistry.json`, `registry/v1/index.json`, `catalog/v1/components/**/manifest.json`) remains 100% functional as a zero-server fallback regardless of dynamic services.
- Any web portal passes automated accessibility checks and renders accurately from canonical registry projections.

### Definition of Done

- Adoption gate evidence recorded in an ADR before implementation.
- All automated contract, accessibility, security, and backward-compatibility tests pass in CI.
- Operational runbook, hosting cost envelope, and security boundaries documented prior to public launch.

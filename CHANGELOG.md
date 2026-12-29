# Changelog

All notable changes to **KronRegistry** are documented in this file.

This project follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [1.3.0] - 2026-12-29 (Universal Agent-First Infrastructure, Knowledge Graph, TUF-Lite Federation, Conformance Kit & Wave 4 Catalog)

### Added

- **Wave 4 Track A Catalog & Multi-Domain Blueprint Expansion (`taxonomyVersion: 1.6.0`, `41` active capabilities, `26` verified components across `21` namespaces, `24/24` installable with SHA-256 digests, `11` blueprints):**
  - `org.apache/kafka` (`stable`, `4.4.0`, `Apache-2.0`, `docker.io/apache/kafka:4.4.0` with verified SHA-256 digest) — drop-in event-streaming substitute for `io.nats/nats-server`.
  - `org.mlflow/mlflow` (`stable`, `3.19.0`, `Apache-2.0`, PyPI wheel with verified SHA-256 digest) — ML & scientific experiment tracking and model registry (`ml.experiment.tracking`).
  - `com.caddyserver/caddy` (`stable`, `2.11.9`, `Apache-2.0`, `docker.io/library/caddy:2.11.9` with verified SHA-256 digest) — automatic TLS reverse proxy & HTTP/3 edge gateway (`gateway.reverse-proxy.tls`).
  - `com.grafana/grafana` (`stable`, `13.4.1`, `AGPL-3.0-only`, `docker.io/grafana/grafana:13.4.1` with verified SHA-256 digest) — operational observability dashboards (`observability.dashboards.visualization`).
  - **Three new provider-neutral blueprints:** `cl.blandskron/event-driven-streaming-platform`, `cl.blandskron/scientific-ml-experiment-platform`, and `cl.blandskron/secure-multi-agent-edge-platform` (defaulting to Keycloak & NATS with bidirectional swaps to KronIAM & Apache Kafka).
- **Milestone M6 (`v1.8.0` prep) — Open Standard Specification, Conformance Test Kit, Manifest Scaffolder, Multi-Language Stdlib Clients & 12-Scenario Validation Lab:**
  - Published vendor-neutral RFC-2119 [`docs/SPECIFICATION.md`](docs/SPECIFICATION.md) defining Core, Security, and Composition conformance levels for independent KronRegistry-compatible static registries.
  - Added automated Conformance Test Kit (`src/application/conformance.mjs`, `scripts/conformance.mjs`, `kronregistry conformance --root <dir> | --url <https-url>`) verifying static discovery, JSON Schemas, ID parity, SPDX allowlist, security linting, TUF-lite `snapshot.json`/Ed25519 signatures, revocations, blueprints, and Knowledge Graph compliance.
  - Added honest read-only GitHub manifest scaffolder (`src/application/scaffolder.mjs`, `scripts/scaffold.mjs`, `kronregistry scaffold --from-github <owner/repo>`) that populates only verifiable GitHub metadata and marks unverified fields explicitly as provisional TODOs.
  - Added zero-dependency read-only Python 3 (`sdks/python/kronregistry_client.py`) and Go 1.22+ (`sdks/go/kronregistry.go`) clients with TUF-lite snapshot SHA-256 verification.
  - Added 1-step MCP setup instructions for Claude Code, OpenAI Codex CLI, Gemini CLI, VS Code, and Cursor in [`docs/AGENT_GUIDE.md`](docs/AGENT_GUIDE.md), plus an automated 12-scenario Kron + external validation lab (`tests/ecosystem-validation.test.mjs`).
  - Closed remaining `M1–M6` acceptance gates: bounded PubGrub-lite version-scoped dependency backtracking in `src/application/resolver.mjs`, TUF-lite signed snapshot expiration (`expiresAt` / `SNAPSHOT_EXPIRED`) defense in `src/application/trust-snapshot.mjs` and `federation.mjs`, 1:1 runtime ESM ↔ `types/index.d.ts` export parity check in `tests/sdk-and-cli.test.mjs`, progressive-view `agenticUx` token metrics in `scripts/bench.mjs`, CI conformance gate in `.github/workflows/ci.yml`, and full documentation alignment across `docs/ARCHITECTURE.md`, `docs/MANIFEST_SPEC.md`, `AGENTS.md`, and `ROADMAP.md`.
- **Milestone M5 (`v1.7.0` prep) — Schema Memoization, Tier 1 Static Sharding, Reproducible Benchmarks & Web Explorer v2:**
  - Memoized compiled `RegExp` patterns inside `src/schema/validator.mjs` (`MAX_REGEX_CACHE_SIZE = 2048`) to eliminate redundant regex recompilation across schemas and large catalogs.
  - Added Tier 1 Static Sharding compiler & selective shard query client (`src/application/shard-builder.mjs`, `buildStaticShards`, `queryStaticShards`, `SHARDING_AUTO_THRESHOLD = 500`, opt-in `--shards` on `scripts/build.mjs`) producing deterministic inverted capability/category shards, paginated directories, and sparse graph adjacency.
  - Added reproducible benchmark suite (`scripts/bench.mjs`, `npm run bench`, `kronregistry bench`) measuring live catalog latencies alongside clearly labeled synthetic architectural scale stress tests.
  - Upgraded static Web Explorer (`index.html`, `portal/app.js`, `portal/styles.css`) with lazy-loaded tab fetches (`compatibility.json` & `graph.json` on demand), expanded multi-facet filters (`capability`, `protocol`, `runtime`, `platform`, `hasDigest`), synonym-aware search, and an interactive client-side Blueprint Slot Substitution Playground with live wiring checks and downloadable `kronregistry-lock.json` — preserving zero CDNs, zero `innerHTML`, and WCAG AA accessibility.
- **Milestone M4 (`v1.6.0` prep) — Security Hardening, Trust Ladder `L0–L3`, Advisory OSV Auditor & TUF-Lite Signed Federation ([ADR-0013](docs/DECISIONS.md#adr-0013)):**
  - Added objective Trust Ladder classification (`L0–L3`, `classifyTrustLevel`) and static OWASP/agent security linter (`src/domain/security-linter.mjs`) enforced in both `validateRegistry` and `loadFederatedCatalog`: Trojan Source / invisible & bidi Unicode detection, indirect prompt-injection blocking, declarative `installCommand` safety (forbidding `curl|sh`, `irm|iex`, `base64 -d|sh`, `eval`, cleartext `http://`, and `:latest` tags on `stable` components), cross-namespace Damerau-Levenshtein typosquatting guard, and optional `governance.validation.ownershipProof` verification.
  - Added read-only advisory OSV.dev PURL vulnerability auditor (`src/application/osv-auditor.mjs`, `kronregistry osv-audit`, `npm run osv:audit`, and SHA-pinned weekly workflow `.github/workflows/osv-audit.yml` with `autoMergeAllowed: false`), and expanded `src/application/release-monitor.mjs` with bounded timeouts and native `quay.io` / `ghcr.io` OCI tag probes.
  - Added deterministic TUF-lite static integrity snapshots (`registry/v1/snapshot.json`, `schemas/v1/snapshot.schema.json`) with optional Node.js native Ed25519 signing/verification (`src/application/trust-snapshot.mjs`) and static revocations feed (`catalog/v1/revocations.json` -> `registry/v1/revocations.json`, `schemas/v1/revocations.schema.json`).
  - Hardened `src/application/federation.mjs` with `AbortSignal.timeout`, response byte caps, bounded concurrency, `ETag`/`If-None-Match` (`304 Not Modified`) caching, `summary.id === manifest.id` parity, snapshot & Ed25519 signature verification, revocations quarantine (`COMPONENT_REVOKED`), security lint quarantine, remote freshness checks, and federated blueprints loading; added air-gapped static bundler `kronregistry mirror` (`src/application/mirror.mjs`, `scripts/mirror.mjs`).
- **Milestone M3 (`v1.5.0` prep) — Universal `1.x` Additive Contracts, Static Typed Knowledge Graph, Capability Solver, Wiring Verification & Reproducible PURL Lockfiles ([ADR-0012](docs/DECISIONS.md#adr-0012)):**
  - Extended `schemas/v1/{component,blueprint,discovery}.schema.json` additively (100% backward-compatible with `1.0.0` manifests) with PURL (`ECMA-427`), version-scoped artifacts, structured `securityPosture`, `upgradePolicy`, `minMemoryMb`/`gpuRequired`/`airGapCapable`, `requiredCapabilities`/`optionalCapabilities`, `asyncapi`/`graphql`/`grpc-proto`/`a2a-agent-card`/`mcp-server-json` API contracts, `deploymentModes`, and `wiring[].protocolIds[]`.
  - Added 4 Draft 2020-12 schemas (`capabilities.schema.json`, `categories.schema.json`, `graph.schema.json`, `lockfile.schema.json`) validated automatically in `validateRegistry`.
  - Upgraded `validateSpdxLicenseAllowlist` to support balanced parenthesized SPDX expressions (`(Apache-2.0 OR MIT)`) and strictly validate `WITH` license exceptions against an official SPDX exception allowlist.
  - Added deterministic static typed Knowledge Graph projection (`registry/v1/graph.json`, `src/application/knowledge-graph.mjs`) with 10 typed relations and explicit epistemic provenance, served via static Pages, HTTP API (`GET /api/v1/graph`), MCP resource (`kronregistry://graph`), and SDK (`getKnowledgeGraph`).
  - Added deterministic ECMA-427 PURL builder (`src/domain/purl.mjs`), reproducible SHA-256 lockfile generator (`src/application/lockfile.mjs`, `--lock`), capability-driven stack synthesizer (`src/application/capability-solver.mjs`, MCP `resolve_capabilities`, CLI `kronregistry compose`), automatic `compatibleSubstitutes[]`, and blueprint wiring protocol verification (`WIRING_PROTOCOL_MISMATCH`, `--strict-wiring`).
- **Milestone M2 (`v1.4.0` prep) — Intelligent BM25 Discovery, Neutral Evidence Ranking, MCP Resources/`outputSchema` & Progressive Skills:**
  - Added controlled capability `aliases[]` to `schemas/v1/taxonomy.schema.json` and `catalog/v1/taxonomy.json` (`taxonomyVersion: 1.5.0`), projecting deterministic `synonyms` and objective evidence metadata (`externalAudit`, `hasDigest`, `hasAdvisories`, `hasApiContract`, `evidenceCount`, `verifiedAt`) into `registry/v1/search-index.json`.
  - Upgraded `src/application/query-engine.mjs` to exact-boundary BM25 + light stemming + controlled taxonomy synonyms + strictly provider-neutral Evidence Score (`evidenceScore`, `evidenceBreakdown`, `matchReasons`, and namespace-invariant tie-breaking), eliminating substring false positives (`"rag"` no longer matches `"storage"`), fixing natural-language queries (`"local RAG system"`, `"secrets manager"`, `"multi-agent authentication observability"`), and adding `tag`, `standard`, `componentType`, `namespace`, `externalAudit`, and `hasDigest` filters across SDK, CLI, HTTP API, OpenAPI, and MCP.
  - Added MCP `resources/list`, `resources/templates/list`, `resources/read` (`kronregistry://discovery`, `index`, `blueprints`, `taxonomy`, `components/{ns}/{name}`, `blueprints/{ns}/{name}`), and protocol-gated `outputSchema` (`>= 2025-06-18`) in `src/mcp/`.
  - Added on-demand progressive `references/` for `discover-components` and `evaluate-stack` plus the new portable read-only `skills/compose-architecture/SKILL.md` skill (4 skills total).
- **Milestone M1 (`v1.3.0` prep) — Progressive Views, Lazy MCP Resolution, In-Process CLI & Supply-Chain Hardening:**
  - Added progressive disclosure views (`compact`, `install`, `security`, `full`) via `projectComponentView` (`src/application/component-view.mjs`), `getComponent(id, { view })`, MCP `get_component` (`view`), MCP `list_capabilities` (`view: "compact"`), and new unified CLI subcommand `kronregistry get <id> --view <view>` (`scripts/get.mjs`), cutting `get_component` payloads by `>95%` in `install`/`compact` modes.
  - Added `DEFAULT_REGISTRY_POLICY` and injectable `registryPolicy` options across `src/domain/verification-rules.mjs`, `src/domain/rules.mjs`, `src/domain/blueprint-rules.mjs`, `src/application/registry-validator.mjs`, and `src/application/federation.mjs` so third-party forks run with zero hardcoded BLANDSKRON defaults.
  - Added live-verified cryptographic digests (`sha256:` / `sha512:`) to the remaining 6 installable components (`cl.blandskron/kroniam`, `cl.blandskron/agnara`, `cl.blandskron/krondesignsystem`, `com.ollama/ollama`, `io.valkey/valkey`, `tech.qdrant/qdrant`), reaching `20/20` installable digest coverage.
  - Added `npm` package distribution entry alongside `oci` in `server.json`, pinned `Dockerfile` `node:24-alpine` by verified multi-arch SHA-256 digest, enabled GHCR OCI `provenance: mode=max`, `sbom: true`, and keyless Cosign signing in `.github/workflows/publish-mcp.yml`, and migrated MCP Registry checks to `/v0.1/servers`.
  - Consolidated Stage 2 Series `1.x` strategic roadmap (`v1.3.0`–`v1.8.0`) and empirically revalidated two-tier Track C scaling thresholds in [`ROADMAP.md`](ROADMAP.md).

### Changed

- **Stage 1 Documentation Consolidation & Closure:** Merged all 11 individual files under `docs/adr/` into a single canonical ledger ([`docs/DECISIONS.md`](docs/DECISIONS.md), ADR-0001 through ADR-0011), unified component manifest and capability-slot blueprint normative rules in [`docs/MANIFEST_SPEC.md`](docs/MANIFEST_SPEC.md), documented blueprint contribution steps in [`CONTRIBUTING.md`](CONTRIBUTING.md), added the complete ESM SDK & unified CLI reference table in [`docs/AGENT_GUIDE.md`](docs/AGENT_GUIDE.md), aligned the exact 21-license OSI SPDX allowlist in [`docs/GOVERNANCE.md`](docs/GOVERNANCE.md), and synchronized [`ROADMAP.md`](ROADMAP.md), [`AGENTS.md`](AGENTS.md), [`SECURITY.md`](SECURITY.md), [`README.md`](README.md), `skills/*/SKILL.md`, and generated [`llms.txt`](llms.txt) to the live `v1.2.0` multi-channel release (15 single-purpose canonical Markdown documents).
- **MCP Efficiency & Protocol Conformance (`src/mcp/`):** Minified MCP JSON text responses, gated `structuredContent` strictly to negotiated protocol versions `>= 2025-06-18`, upgraded local manifest lookups to $O(1)$ index-backed reads, upgraded remote stack/blueprint resolution to timeout-bounded, size-capped lazy BFS (eliminating $N+1$ HTTP catalog fetches), and switched fast unified CLI subcommands (`search`, `get`, `resolve`, `blueprint`) to in-process dispatch.

### Fixed

- **Version-Matched Resolution Commands & Digests (`src/application/resolver.mjs`, `schemas/v1/resolution-plan.schema.json`):** Resolving historical version constraints (e.g., `cl.blandskron/kroniam@<1.1.0`) now emits version-matched `installCommand`, clears unverified digests (`digest: null`), and surfaces `VERSION_COMMAND_SYNTHESIZED` warning instead of returning the latest tag's install command.
- **HTTP API Range Parsing, URI Safety & OpenAPI/TypeScript Parity (`src/api/http-server.mjs`, `src/application/smoke-checker.mjs`, `api/v1/openapi.json`, `types/index.d.ts`, `src/application/registry-validator.mjs`):** Fixed comma-bearing PEP 440 SemVer ranges in `/api/v1/resolve` and blueprint `bind`, wrapped `decodeURIComponent` in `try/catch` (`400 INVALID_URI`), hardened path-containment checks with `path.relative`, defaulted `createKronRegistryHttpServer()` to `PACKAGE_ROOT`, synchronized `types/index.d.ts` and `api/v1/openapi.json` (`validationStatus`, `strictInstallable`), and enabled `federation.example.json` / `server.json` / `resolution-plan.schema.json` checks in `validateRegistry`.
- **npm README ingestion (`package.json`, `tests/sdk-and-cli.test.mjs`):** Removed literal `"readme": "README.md"` from `package.json` (which caused npm's packument metadata to store the 9-character string `"README.md"` instead of reading `README.md` from disk) and added a regression test ensuring `pkg.readme === undefined`.

## [1.2.0] - 2026-12-28 (Zero-Dependency ESM SDK, TypeScript Types, Unified CLI & npmjs.com Polish)

### Added

- **Programmatic Zero-Dependency ESM SDK (`src/index.mjs`) & TypeScript Declarations (`types/index.d.ts`):** Exposes zero-config helpers (`searchCatalog`, `listComponents`, `getComponent`, `listCapabilities`, `listBlueprints`, `resolveStack`, `resolveBlueprint`) plus full engine exports (`package.json` `main`, `types`, `exports` for `.`, `./mcp`, `./api`, and `sideEffects: false`).
- **Unified `kronregistry` CLI & `kronregistry-api` Bin (`scripts/cli.mjs`, `package.json`):** Enables zero-install `npx -y @blandskron/kronregistry <search|resolve|blueprint|mcp|api|federate|validate|freshness|upstream|verify>` alongside `kronregistry-mcp` and `kronregistry-api`, covered by `tests/sdk-and-cli.test.mjs`.

### Changed

- **npmjs.com Package Presentation (`README.md`, `package.json`):** Added Shields.io status badges, top-of-page `npx` / SDK / MCP Quick Start snippets, 8-blueprint summary table, enriched keywords, and canonical absolute GitHub/Pages URLs so every link renders cleanly on `npmjs.com` as well as GitHub.
- **Idempotent Multi-Channel Release Ordering (`.github/workflows/publish-mcp.yml`):** Publishes `@blandskron/kronregistry` to npm (OIDC Trusted Publishing or `NPM_TOKEN` with `--provenance`) before Official MCP Registry verification, and checks existing MCP Registry versions cleanly so manual workflow re-runs never fail on already-published versions.

## [1.1.0] - 2026-12-28 (10/10 Installable Coverage, 22 Components, 8 Blueprints & Automated Multi-Channel Publishing)

### Added

- **Automated Multi-Channel Release Pipeline (`.github/workflows/publish-mcp.yml`):** Tag-version parity gate, multi-arch GHCR OCI push, optional Docker Hub mirror (`DOCKERHUB_TOKEN`), Cosign-verified Official MCP Registry OIDC publishing, idempotent npm publishing (`--provenance --access public` supporting both `NPM_TOKEN` and npm Trusted Publishing OIDC), and automated GitHub Release creation on `v*` tags.
- **Wave 3 Full 10/10 Installable Coverage & Interchangeable Blueprints (`taxonomyVersion: 1.4.0`, 38 capabilities, 22 components across 17 namespaces, 8 blueprints):**
  - `dev.agentgateway/agentgateway` (`stable`, `1.8.1`, `Apache-2.0`, GitHub Releases with verified SHA-256 digest) — first installable component in `mcp-gateway`, achieving 10/10 installable category coverage.
  - `ai.vllm/vllm` (`beta`, `0.36.0`, `Apache-2.0`, `docker.io/vllm/vllm-openai:v0.36.0` with SHA-256 digest) — drop-in `local-inference` substitute for `com.ollama/ollama`.
  - `io.jaegertracing/jaeger` (`stable`, `2.23.0`, `Apache-2.0`, `docker.io/jaegertracing/jaeger:2.23.0` with SHA-256 digest) — CNCF graduated OTLP distributed tracing backend.
  - `io.nats/nats-server` (`stable`, `2.15.4`, `Apache-2.0`, `docker.io/library/nats:2.15.4` with SHA-256 digest) — drop-in `response-cache` / `storage.pubsub.streams` alternative to `io.valkey/valkey`.
  - **Seventh & Eighth Multi-Provider Blueprints:** `cl.blandskron/open-observability-stack` (`beta`, `1.0.0`, 100% CNCF Collector + Prometheus + Jaeger) and `cl.blandskron/governed-mcp-agent-gateway` (`stable`, `1.0.0`, Agentgateway + KronIAM/Keycloak + OPA + optional Prometheus).
- **Wave 2 Multi-Provider Catalog Expansion (`taxonomyVersion: 1.3.0`, 36 capabilities, 18 components across 13 namespaces) & Verified Federation Example:**
  - `io.milvus/milvus` (`stable`, `3.0.8`, `Apache-2.0`, `docker.io/milvusdb/milvus:v3.0.8` with SHA-256 digest) — verified drop-in substitute for `tech.qdrant/qdrant` in the `local-ai-rag-stack` `vector-store` slot.
  - `io.opentelemetry/opentelemetry-collector` (`beta`, `0.167.0`, `Apache-2.0`, `docker.io/otel/opentelemetry-collector-contrib:0.167.0` with SHA-256 digest).
  - `io.github.aquasecurity/trivy` (`beta`, `0.77.0`, `Apache-2.0`, `docker.io/aquasec/trivy:0.77.0` with SHA-256 digest).
  - `org.opentofu/opentofu` (`stable`, `1.13.13`, `MPL-2.0`, GitHub Releases `opentofu/opentofu` with verified `SHA256SUMS` digest).
  - **Sixth Multi-Provider Blueprint (`cl.blandskron/supply-chain-hardened-delivery`, `beta`, `1.0.0`):** 100% third-party DevSecOps & IaC pipeline composing OpenTofu, Trivy, OPA, Cosign, and optional OpenBao.
  - **Runnable Federation Reference (`examples/federation.example.json`):** Schema-validated federation configuration verified continuously in `tests/federation.test.mjs`.
- **Full 10-Category Catalog Expansion (`taxonomyVersion: 1.2.0`, 33 capabilities, 14 components across 9 namespaces):** Onboarded four live-verified stable CNCF/Linux Foundation open-source components covering the previously empty `observability`, `security`, and `developer-tools` categories and adding the first live `io.github.<owner>/*` component:
  - `io.prometheus/prometheus` (`stable`, `3.17.0`, `Apache-2.0`, `docker.io/prom/prometheus:v3.17.0` with verified SHA-256 digest).
  - `org.openpolicyagent/opa` (`stable`, `1.23.3`, `Apache-2.0`, `docker.io/openpolicyagent/opa:1.23.3` with verified SHA-256 digest).
  - `org.openbao/openbao` (`stable`, `2.7.4`, `MPL-2.0`, `docker.io/openbao/openbao:2.7.4` with verified SHA-256 digest).
  - `io.github.sigstore/cosign` (`stable`, `3.1.7`, `Apache-2.0`, GitHub Releases `sigstore/cosign` with verified `cosign_checksums.txt` SHA-256 digest).
- **Fifth Multi-Provider Blueprint (`cl.blandskron/governed-observable-service`, `stable`, `1.0.0`):** Composes an OIDC identity provider (`cl.blandskron/kroniam`, swappable with `org.keycloak/keycloak`), capability backend (`cl.blandskron/agnara`), Rego policy engine (`org.openpolicyagent/opa`), Prometheus metrics monitoring (`io.prometheus/prometheus`), and optional secrets management (`org.openbao/openbao`).

### Changed

- **Upstream release monitor hardening (`src/application/release-monitor.mjs`, `.github/workflows/upstream-monitor.yml`):** Supports optional `GITHUB_TOKEN` / `GH_TOKEN` scoped strictly to `https://api.github.com` (never sent to Docker Hub, PyPI, or npm) with `X-GitHub-Api-Version: 2022-11-28`, and prefers stable non-prerelease GitHub Releases over release candidates.
- **Catalog sync (`cl.blandskron/kronrag` -> `0.3.0`):** Verified and updated `cl.blandskron/kronrag` to published upstream release `0.3.0` (`2026-12-28`, multi-arch Docker Hub OCI image `blandskron/kronrag:0.3.0` with SHA-256 manifest-list digest, bundled `kronrag init` setup kit export, API-backed `kronrag load` folder synchronization, OpenAPI `3.1.0` v`0.3.0`), and regenerated deterministic static projections.

## [1.0.0] - 2026-12-27 (First Stable Release — Multi-Provider Catalog, Blueprints & MCP Packaging)

### Added

- **Verified Third-Party Open-Source Components:** Onboarded four live-verified community infrastructure components under independent reverse-DNS namespaces, expanding the catalog to 10 components (`8` installable across `5` namespaces) and `29` taxonomy capabilities (`taxonomyVersion: 1.1.0`):
  - `org.keycloak/keycloak` (`stable`, `26.8.4`, `Apache-2.0`, `quay.io/keycloak/keycloak:26.8.4` with verified SHA-256 manifest-list digest) — verified drop-in substitute for the `identity-provider` capability slot.
  - `tech.qdrant/qdrant` (`stable`, `1.21.0`, `Apache-2.0`, `docker.io/qdrant/qdrant:v1.21.0`, OpenAPI + gRPC).
  - `io.valkey/valkey` (`stable`, `9.2.2`, `BSD-3-Clause`, `docker.io/valkey/valkey:9.2.2`).
  - `com.ollama/ollama` (`beta`, `0.40.26`, `MIT`, `docker.io/ollama/ollama:0.40.26`).
- **Multi-Provider Application Blueprints (4 total):**
  - `cl.blandskron/local-ai-rag-stack` (`beta`, `1.0.0`, 100% third-party defaults: `com.ollama/ollama` + `tech.qdrant/qdrant` + optional `io.valkey/valkey`).
  - `cl.blandskron/authenticated-web-application` (`stable`, `1.0.0`, `cl.blandskron/kroniam` swappable with `org.keycloak/keycloak` + `cl.blandskron/agnara` + optional `io.valkey/valkey` & `cl.blandskron/krondesignsystem`).
- **MCP Server CLI Packaging & Official Schema Conformance:** Updated `package.json` (`@blandskron/kronregistry@1.0.0`, `mcpName`, `bin.kronregistry-mcp`, `files` allowlist) and validated `server.json` (`1.0.0`, description <= 100 chars) directly against `https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json`.
- **Release Monitor Multi-Tag Normalization (`src/application/release-monitor.mjs`):** Supports `v`-prefixed Docker Hub tags, fetches up to 100 tags per page, and falls back cleanly to GitHub Releases when page 1 only contains OS/GPU variant tags.

### Fixed

- **GitHub Pages `.well-known` publication (`.github/workflows/pages.yml`):** Upgraded SHA-pinned GitHub Pages actions (`configure-pages@v6.0.0`, `upload-pages-artifact@v5.0.1`, `deploy-pages@v5.0.1`) with `include-hidden-files: true` on `_site` so `/.well-known/kronregistry.json` and `.nojekyll` are published live on GitHub Pages.
- **Subpath-hosted static federation (`src/application/federation.mjs`, `tests/federation.test.mjs`):** Derived the static site base prefix before `/.well-known/` so project-hosted GitHub Pages registries (e.g., `/KronRegistry/`) resolve index and manifest URLs cleanly with stricter prefix-scoped SSRF fencing.
- **Live URL freshness check (`catalog/v1/components/cl.blandskron/krondesignsystem/manifest.json`):** Updated npm registry validation evidence URL to the official machine-readable `https://registry.npmjs.org/@blandskron/design-system` endpoint (`brokenUrls: 0`).

### Changed

- **Documentation consolidation & unified roadmap:** Consolidated fragmented cycle docs into four core guides ([ARCHITECTURE.md](docs/ARCHITECTURE.md), [MANIFEST_SPEC.md](docs/MANIFEST_SPEC.md), [AGENT_GUIDE.md](docs/AGENT_GUIDE.md), [GOVERNANCE.md](docs/GOVERNANCE.md)), removed redundant/resolved working notes, replaced `ROADMAP.md` with a single unified roadmap, and aligned OpenAPI (`api/v1/openapi.json`), MCP server, and release monitor versions to `1.0.0`.

## [0.7.0] - 2026-12-27 (Cycle 7 — Static-First Web Portal, Read-Only OpenAPI 3.1.0 API & Upstream Release Monitor)

### Added

- **Adoption Gate & ADR:** Recorded baseline adoption metrics and zero-always-on-cost scoping in [ADR-0010](docs/DECISIONS.md#adr-0010) and [ROADMAP.md](ROADMAP.md).
- **Accessible Static-First Web Catalog Explorer (`index.html`, `portal/styles.css`, `portal/app.js`):** Zero-dependency, zero-CDN, zero-`innerHTML` browser explorer supporting light/dark mode, keyboard ARIA tabs, `<dialog>` manifest/blueprint inspector, multi-facet filtering, compatibility matrix, and `<noscript>` static fallback; staged automatically in `.github/workflows/pages.yml` and verified in `npm run smoke`.
- **Stateless Read-Only HTTP API & OpenAPI 3.1.0 (`api/v1/openapi.json`, `src/api/http-server.mjs`, `scripts/api-server.mjs`):** Exposes `/api/v1/{health,openapi.json,discovery,components,capabilities,categories,compatibility,resolve,blueprints}` with SHA-256 `ETag`/`304 Not Modified`, `Cache-Control`, strict CSP security headers, RFC 9457 Problem Details errors, `405` write blocking, and 100% static JSON fallback parity.
- **Human-Reviewed Upstream Release Monitor (`src/application/release-monitor.mjs`, `scripts/check-upstream.mjs`, `.github/workflows/upstream-monitor.yml`):** Probes upstream Docker Hub/OCI, PyPI, npm, and GitHub Releases in read-only advisory mode (`autoMergeAllowed: false`) for human maintainer review.
- **Operations Guidance & Tests:** Documented hosting cost envelope and triage procedures in [docs/GOVERNANCE.md](docs/GOVERNANCE.md), with test coverage in `tests/http-api.test.mjs`, `tests/portal-accessibility.test.mjs`, and `tests/release-monitor.test.mjs`.

## [0.6.0] - 2026-12-27 (Cycle 6 — Third-Party Federation, Governance & Automated Verification)

### Added

- **Federation Contract & Fault-Isolated Loader (`schemas/v1/federation.schema.json`, `src/application/federation.mjs`, `scripts/federate.mjs`):** Aggregates independent KronRegistry-compatible static catalogs discovered via `/.well-known/kronregistry.json` with ascending priority collision resolution, strict `allowedNamespaces` fencing, full remote schema validation, SSRF origin guards, and fault quarantine.
- **Namespace Ownership, SPDX Allowlist & Provenance Verification (`src/domain/verification-rules.mjs`, `scripts/verify-submission.mjs`):** Enforces reserved official namespaces (`cl.blandskron`), GitHub owner parity (`io.github.<owner>`), domain reverse-DNS host matching, OSI-approved SPDX license allowlists, and exact SHA-256/SHA-512 digest lengths inside `npm run validate -- --strict`.
- **Freshness Auditor & Scheduled Workflow (`src/application/freshness-auditor.mjs`, `scripts/freshness-report.mjs`, `.github/workflows/freshness-audit.yml`):** Weekly scheduled freshness audit publishing Markdown step summaries with optional `--check-urls` upstream reachability checks.
- **Governance & ADR Docs:** Added [docs/GOVERNANCE.md](docs/GOVERNANCE.md), [ADR-0009](docs/DECISIONS.md#adr-0009), `tests/verification-rules.test.mjs`, and `tests/federation.test.mjs`.

## [0.5.0] - 2026-12-27 (Cycle 5 — Read-Only MCP Server & Portable Agent Skills)

### Added

- **Read-Only MCP Server (`src/mcp/`, `scripts/mcp-server.mjs`):** Zero-dependency JSON-RPC 2.0 `stdio` MCP server exposing five read-only, idempotent tools (`search_components`, `get_component`, `list_capabilities`, `resolve_stack`, `list_blueprints`) backed by either offline local projections (`--root`) or SSRF-safe remote static HTTPS mirrors (`--remote`).
- **MCP Registry Manifest (`server.json`):** Standard `server.json` descriptor aligned with `https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json`.
- **Portable Agent Skills (`skills/*/SKILL.md`):** Shipped `discover-components`, `evaluate-stack`, and `author-manifest` conforming to the open Agent Skills format, validated automatically in `npm run validate -- --strict` via `src/domain/skill-validator.mjs` (front matter, 500-line limit, least-privilege `allowed-tools`, and OWASP remote-script execution prevention).
- **Documentation, ADR & Tests:** Documented MCP setup and security controls in [docs/AGENT_GUIDE.md](docs/AGENT_GUIDE.md), [ADR-0008](docs/DECISIONS.md#adr-0008), `tests/skills-conformance.test.mjs`, and `tests/mcp-server.test.mjs`.

## [0.4.0] - 2026-12-27 (Cycle 4 — Reusable Application Blueprints & KronForge Interoperability)

### Added

- **Blueprint Contracts (`schemas/v1/blueprint.schema.json`, `schemas/v1/blueprints.schema.json`):** Capability-slot application blueprint specification supporting provider-neutral slot overrides, wiring topology, security prerequisites, and verified default bindings.
- **Verified Initial Blueprints (`catalog/v1/blueprints/cl.blandskron/`):** `cl.blandskron/authenticated-rag-service` (`beta`, `1.0.0`) and `cl.blandskron/dual-surface-capability-service` (`stable`, `1.0.0`).
- **Blueprint Validation, Substitution Engine & CLI (`src/domain/blueprint-rules.mjs`, `src/application/blueprint-resolver.mjs`, `scripts/blueprint.mjs`):** Validates slot capability conformance, maturity/installability honesty, and full dependency resolution; supports third-party substitution via `--bind slot=componentId`.
- **Static Projection, Interoperability & ADR:** Deterministically generates `registry/v1/blueprints.json`, documents read-only KronForge interoperability in [docs/AGENT_GUIDE.md](docs/AGENT_GUIDE.md#5-external-orchestrator-interoperability-non-normative), adds [ADR-0007](docs/DECISIONS.md#adr-0007), `.gitattributes` (LF), `tests/blueprint-rules.test.mjs`, and `tests/blueprint-resolver.test.mjs`.

## [0.3.0] - 2026-12-27 (Cycle 3 — Dependency & Compatibility Resolution)

### Added

- **SemVer Range Engine (`src/domain/semver-range.mjs`):** Zero-dependency parser and evaluator supporting exact matches, inequality, comparator bounds (`>=1.0.4,<1.1`), caret, tilde, wildcards, AND/OR composition, safe prerelease matching, and `maxSatisfying`.
- **Dependency & Compatibility Resolver (`src/application/resolver.mjs`, `scripts/resolve.mjs`):** Computes deterministic topological install plans, optional integration suggestions, aggregated runtime requirements & services, platform intersections, and structured conflict diagnostics.
- **Static Compatibility Matrix, Schemas & ADR:** Added `registry/v1/compatibility.json`, `schemas/v1/compatibility.schema.json`, `schemas/v1/resolution-plan.schema.json`, [ADR-0006](docs/DECISIONS.md#adr-0006), `tests/semver-range.test.mjs`, and `tests/resolver.test.mjs`.

## [0.2.0] - 2026-12-27 (Cycle 2 — Static Publishing, Search & Discovery)

### Added

- **Static Search Index & Query Engine (`registry/v1/search-index.json`, `src/application/query-engine.mjs`, `scripts/search.mjs`):** Normalized tokens, 8 facet buckets, deterministic multi-facet filtering, and `--json` CLI.
- **Static HTTP Smoke Verification & Pages Workflow (`src/application/smoke-checker.mjs`, `.github/workflows/pages.yml`):** Loopback HTTP verifier and SHA-pinned GitHub Pages workflow gated behind `npm run quality`.
- **ADR & Tests:** Added [ADR-0005](docs/DECISIONS.md#adr-0005), `tests/query-engine.test.mjs`, and `tests/smoke-site.test.mjs`.

## [0.1.0] - 2026-12-27 (Cycle 1 — Architecture, Schemas & Initial Catalog)

### Added

- **Static Registry Architecture:** JSON + JSON Schema Draft 2020-12 + GitHub Pages layout (`.nojekyll`, `.well-known/kronregistry.json`, `schemas/v1/`, `catalog/v1/`, `registry/v1/`, `llms.txt`).
- **Controlled Taxonomy & Verified Initial Catalog:** 10 categories, 25 capabilities, and 6 verified BLANDSKRON manifests (`kroniam`, `agnara`, `kronrag`, `krondesignsystem`, `kronllm`, `kronmcp`).
- **Zero-Dependency Validation & Build Engine (`src/`, `scripts/`, `tests/`):** Pure JSON Schema Draft 2020-12 validator, SemVer 2.0.0 comparator, semantic rules, deterministic builder, cross-platform CI (`.github/workflows/ci.yml`), and [ADRs 0001–0004](docs/DECISIONS.md#adr-0001).

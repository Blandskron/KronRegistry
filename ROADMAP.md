# KronRegistry Roadmap

Single consolidated strategic roadmap for **KronRegistry** — an open-source, provider-neutral, static-first, Agent-First universal software discovery, evaluation, and composition infrastructure.

---

## Completed Stage 1 Baseline (`v1.2.0`, Live & Closed)

All foundational architecture cycles (Cycles 1–7), 10/10 installable category coverage, zero-dependency ESM SDK + TypeScript types + unified CLI, and automated OIDC multi-channel publishing are **completed, verified, and live**. Completed Stage 1 deliverables are preserved and are not reopened without empirical technical evidence.

| Channel / Surface | Live Status (`v1.2.0`) |
|---|---|
| **GitHub Pages (Static Registry & Web Explorer)** | Live at [blandskron.github.io/KronRegistry](https://blandskron.github.io/KronRegistry/) (`/.well-known/kronregistry.json`, `llms.txt`, `registry/v1/*`, `catalog/v1/*`, `api/v1/openapi.json`) |
| **npm Package (OIDC Trusted Publishing + Sigstore Provenance)** | Live at [`@blandskron/kronregistry`](https://www.npmjs.com/package/@blandskron/kronregistry) (`kronregistry`, `kronregistry-mcp`, `kronregistry-api`, ESM SDK + `types/index.d.ts`) |
| **GHCR Multi-Arch Container (`linux/amd64`, `linux/arm64`)** | Live at `ghcr.io/blandskron/kronregistry:1.2.0` (`:latest`) |
| **Official MCP Registry (OIDC + Cosign)** | Live as `io.github.Blandskron/kronregistry` (`1.0.0`, `1.1.0`, `1.2.0`) |
| **GitHub Releases & CI Matrix** | Automated release creation on `v*` tags; `64/64` tests (`19` suites), `54/54` static smoke endpoints, `30/30` fresh entries across Ubuntu, Windows, and macOS |

**`v1.2.0` Stage 1 Closure Baseline (`2026-12-29`):** `22` verified components across `17` namespaces (`20` installable covering all `10/10` taxonomy categories, `2` honestly marked `in-development`), `8` multi-provider capability-slot blueprints, `38` active capabilities (`taxonomyVersion: 1.4.0`), `3` Agent Skills, runnable `examples/federation.example.json`, `15` single-purpose canonical Markdown documents, and `$0/month` static hosting cost.

---

## Ongoing Operational Tracks (Revalidated `2026-12-29`)

### Track A — Catalog Maintenance & Evidence-Gated Expansion

- **Completed on `develop`:** Verified SHA-256/SHA-512 provenance digests across all `20/20` installable components (`kroniam`, `agnara`, `krondesignsystem`, `ollama`, `valkey`, and `qdrant` closed in M1.3).
- Promote `cl.blandskron/kronllm` and `cl.blandskron/kronmcp` from `in-development` to installable entries only once their upstream repositories publish verifiable tagged releases and packages (surfaced by `.github/workflows/upstream-monitor.yml`, always human-reviewed).
- Onboard additional Kron ecosystem repositories (`KronDocs`, `KronFlow`, `KronLearn`, `KronPlan`, `KronCode`, `KronAstro`) and third-party OSI-licensed components/blueprints strictly upon primary-source verification per [docs/GOVERNANCE.md](docs/GOVERNANCE.md) — never fabricate entries or versions.
- Maintain verification freshness within the 90-day target window via `.github/workflows/freshness-audit.yml` and review weekly upstream drift and advisory OSV vulnerability checks.

### Track B — Multi-Channel Distribution & Supply-Chain Hardening

- **Completed:** Automated OIDC publishing to GitHub Pages, GHCR, npm (with Sigstore provenance), Official MCP Registry, and GitHub Releases via `.github/workflows/publish-mcp.yml`.
- **Planned (`v1.3.0`):** Advertise the `npm` package alongside `oci` in `server.json`, migrate Official MCP Registry checks from `/v0/servers` to `/v0.1/servers`, pin the `Dockerfile` base image by SHA-256 digest, and attach Cosign signatures, SBOMs, and SLSA provenance attestations to GHCR images.
- **Optional:** Enable Docker Hub mirroring (`blandskron/kronregistry`) when `DOCKERHUB_TOKEN` is configured.

### Track C — Adoption-Gated Scaling (Revalidated Two-Stage Thresholds)

Synthetic architectural benchmarks (`100` to `1,000,000` components, Node.js 24) demonstrated that static CDN-hosted sharded projections scale to `100,000–1,000,000` components with `< 1 ms` lookup latency and `3–18 KB` Brotli shards at `$0` database cost. Track C is therefore split into two empirically calibrated gates:

1. **Tier 1 — Static Sharding & Sparse Index Gate (`$0/month`, Zero Database):** Triggered when the catalog exceeds **`500` components** OR minified `search-index.min.json` exceeds **`1.5 MB` uncompressed** (currently `56.6 kB` minified / `11.5 kB` Brotli at `22` components). Activates static capability/prefix/metadata/adjacency shards modeled on crates.io RFC 2789 while keeping v1 monolithic projections as a fallback.
2. **Tier 2 — Dynamic Infrastructure Gate (Deferred, Requires New ADR):** Managed databases, dynamic search services, write APIs, or live edge query workers remain strictly deferred ([ADR-0010](docs/DECISIONS.md#adr-0010)) until **at least one** real adoption threshold is crossed and approved by a new ADR in [docs/DECISIONS.md](docs/DECISIONS.md):
   - Registered catalog exceeds **`10,000` verified components** across **`>= 50` external namespaces**, OR
   - Sustained external community submissions exceed **`10` pull requests per week** (Git write-throughput bottleneck), OR
   - Demonstrated demand for remote dense semantic search / live write automation that cannot be served by Tier 1 static shards.
   - **Invariant:** Even if Tier 2 is ever activated, static JSON endpoints (`/.well-known/kronregistry.json`, `llms.txt`, `registry/v1/*`, `catalog/v1/*`) must remain 100% functional as a zero-server fallback.

---

## Stage 2 Strategic Evolution — Series `1.x` (`v1.3.0` – `v1.8.0`)

> **Implementation Status (`2026-12-29`):** Milestones **M1 through M6** are **implemented and verified on branch `develop`** (`npm run quality` 100% green, Open Registry Specification conformance `FULL 14/14`, Python stdlib client `3/3` green, `20/20` installable SHA-256 digests complete). Release version bumps, merges to `main`, Git tags, and multi-channel publications remain strictly gated on explicit maintainer authorization.

All planned contract evolutions remain **additive and backward-compatible within `schemas/v1/`** (no forced breaking `v2.0.0` release). Every milestone follows Blandskron Git flow (`develop` → PR + 3-OS CI → `main` → explicit release approval → `v1.x.0` tag → OIDC multi-channel publish).

### Milestone M1 (`v1.3.0`) — Correctness, Token Efficiency & Supply-Chain Hardening

#### M1.1 — Critical Resolver, HTTP API, TypeScript & Validator Fixes
- **Problem:** `resolveComponentStack` emits latest-package `installCommand` even when resolving an older version (`kroniam@<1.1.0` resolves `1.0.1` but returns `:1.1.0`); `http-server.mjs` splits comma-separated PEP 440 ranges (`@>=1.0.4,<1.1`), lacks `try/catch` around `decodeURIComponent` (crash DoS on malformed URI), and throws when `createKronRegistryHttpServer()` is called without `rootDir`; `types/index.d.ts` drifts from runtime return shapes; `registry-validator.mjs` loads but discards `federationSchema` and `resolutionPlanSchema`.
- **Technical Justification:** Reliable agentic discovery requires exact version-command parity, crash-proof HTTP parsing, and accurate TypeScript/OpenAPI contracts.
- **Evidence:** Live audit reproductions on `v1.2.0` (`kroniam@<1.1.0`, `/api/v1/resolve?components=cl.blandskron/agnara@>=1.0.4,<1.1`, `createKronRegistryHttpServer()`, `types/index.d.ts` vs `resolution-plan.schema.json`).
- **Impact:** Critical · **Priority:** P0 · **Dependencies:** `v1.2.0` baseline · **Estimate (Fibonacci):** `5`
- **Risks:** Supporting multi-component query strings alongside comma-bearing PEP 440 ranges requires unambiguous delimiter parsing (repeated `components=` params or smart range-aware splitting).
- **Deliverables:** Version-matched `installCommand` resolution; safe HTTP query/URI parsing with `400 ProblemDetails`; default `PACKAGE_ROOT` in `createKronRegistryHttpServer`; synchronized `types/index.d.ts` + `api/v1/openapi.json`; `registry-validator.mjs` validation of `examples/federation.example.json` and `server.json`.
- **Success Metrics:** `0` TS/OpenAPI contract mismatches; `100%` pass rate on regression tests for historical version resolution, PEP 440 API queries, and malformed URIs.
- **Acceptance Criteria:** `npm run quality` exits `0` with `0` warnings across Linux, Windows, and macOS; `tsc --noEmit` check on `types/index.d.ts` passes cleanly.

#### M1.2 — Progressive MCP Token Optimization, $O(1)$ Lookups & In-Process CLI
- **Problem:** MCP `tools/call` serializes both pretty-printed `content[0].text` and duplicate `structuredContent` (`2.38x` wire overhead; `get_component(kroniam)` costs `5,334` wire tokens); local `get_component` scans the entire catalog on disk ($O(N)$); remote `resolve_stack` triggers $N+1$ sequential HTTP GETs; unified `cli.mjs` spawns a child Node process (`~244 ms` overhead).
- **Technical Justification:** Progressive disclosure (`compact` / `install` / `security` / `full`) and single-pass `compatibility.json` / lazy BFS eliminate context bloat and remote latency cliffs.
- **Evidence:** Reproducible agentic benchmark (`get_component` `view="install"` cuts tokens `5,334 → 176`, **`-96.7%`**; remote resolve drops from `N+1` to `1–3` HTTP GETs).
- **Impact:** Very High · **Priority:** P0 · **Dependencies:** `M1.1` · **Estimate (Fibonacci):** `8`
- **Risks:** Older MCP clients (`2024-11-05`) expect standard `content[0].text` JSON payloads and do not consume `structuredContent`.
- **Deliverables:** `view` parameter on `get_component` and `search_components`; protocol-version-aware minified JSON responses eliminating double serialization; $O(1)$ index-backed local manifest lookup; lazy BFS / `compatibility.json` remote data source; in-process subcommand dispatch in `scripts/cli.mjs`.
- **Success Metrics:** `>= 90%` token reduction on `get_component(view="install")`; `<= 3` HTTP requests on remote `resolve_stack` for 2-component stacks; CLI execution `< 50 ms` warm.
- **Acceptance Criteria:** Automated MCP protocol compatibility tests pass for `2024-11-05`, `2025-03-26`, `2025-06-18`, and `2025-11-25`; benchmark verifies token and HTTP-call targets.

#### M1.3 — Supply-Chain Hardening, `20/20` Digests & Engine Neutrality Refactor
- **Problem:** `6/20` installable components omit SHA-256 digests (`README.md` overstates 100% digest coverage); `Dockerfile` does not pin base image digest; GHCR image lacks Cosign signature, SBOM, and SLSA provenance; `OFFICIAL_NAMESPACES` (`cl.blandskron`) and canonical schema URLs are hardcoded in `src/domain/`; `server.json` omits the `npm` package.
- **Technical Justification:** Enforces evidence honesty, hardens container supply chain via OCI 1.1 / Sigstore, and completes full provider-neutrality for third-party forks ([ADR-0004](docs/DECISIONS.md#adr-0004)).
- **Evidence:** Live catalog audit (`14/22` digests), `Dockerfile`, `.github/workflows/publish-mcp.yml`, `src/domain/verification-rules.mjs`.
- **Impact:** High · **Priority:** P0 · **Dependencies:** None · **Estimate (Fibonacci):** `5`
- **Risks:** Upstream base-image digest pinning requires periodic maintenance bumps.
- **Deliverables:** Verified SHA-256/512 digests for all `20/20` installable entries; injectable `registryPolicy` replacing hardcoded `cl.blandskron` defaults in `src/domain/`; digest-pinned `Dockerfile`; GHCR Cosign signing + `sbom: true` + `provenance: true`; dual `npm` + `oci` `server.json` and `/v0.1/servers` check.
- **Success Metrics:** `20/20` installable components carry verified cryptographic digests; GHCR image passes `cosign verify`; third-party fork test with custom official namespace passes with zero `src/` edits.
- **Acceptance Criteria:** `npm run quality` and `verify:submission` pass across all manifests; release dry-run verifies `server.json` against Official MCP Registry schema.

---

### Milestone M2 (`v1.4.0`) — Intelligent Discovery, Neutral Evidence Ranking & Agentic UX

#### M2.1 — BM25 Lexical Engine, Controlled Taxonomic Synonyms & Evidence-Based Neutral Ranking
- **Problem:** Strict AND lexical search returns `0` results for natural-language queries (`"local RAG system"`, `"secrets manager"`, `"multi-agent authentication observability"`); substring matching causes false positives (`"rag"` matches `"storage"` → `io.nats/nats-server`); alphabetical `id` tie-breaking systematically ranks `cl.blandskron/*` above `org.*`/`io.*`/`tech.*`; no ranking explainability.
- **Technical Justification:** Deterministic zero-dependency BM25 with exact token boundaries, taxonomy-governed synonyms, and a vendor-blind Evidence Score eliminates bias and hallucinations while preserving `$0` static execution.
- **Evidence:** Isolated POC benchmark (`"local RAG system"` `0 → 19` hits; `"secrets manager"` `0 → 16` hits; `org.keycloak/keycloak` scores `83.74` vs `cl.blandskron/kroniam` `67.49` strictly on verifiable provenance evidence).
- **Impact:** Very High · **Priority:** P0 · **Dependencies:** `M1` · **Estimate (Fibonacci):** `8`
- **Risks:** Overly broad synonym lists could dilute precision if not strictly curated in `taxonomy.json`.
- **Deliverables:** Optional `aliases[]` on `taxonomy.json` capabilities; BM25 exact-boundary scorer + light stemmer in `query-engine.mjs`; provider-neutral `evidenceScore`, `evidenceBreakdown`, and `matchReasons[]`; additional filters (`tags`, `standards`, `componentType`, `externalAudit`, `hasDigest`, `namespace`).
- **Success Metrics:** Recall `>= 95%` and Precision@3 `>= 90%` on a 20-query NL test suite; `0` substring false positives; `0` namespace-alphabetical bias.
- **Acceptance Criteria:** Permutation invariance test proves renaming component namespaces never changes rank order; full ranking formula documented in `docs/ARCHITECTURE.md`.

#### M2.2 — Progressive Agent Skills, MCP Resources & `outputSchema`
- **Problem:** `discover-components/SKILL.md` encourages calling unfiltered `list_capabilities` (`17,332` wire tokens); MCP server lacks `resources` (`kronregistry://...`), `outputSchema` (MCP `2025-06-18`/`2025-11-25`), and an architecture composition skill.
- **Technical Justification:** Aligning with `agentskills.io` 3-tier progressive disclosure and modern MCP primitives minimizes context consumption across Codex, Claude Code, and Gemini CLI.
- **Evidence:** Ablations `A1`, `A4` (`domain` filter cuts `list_capabilities` tokens by `87.7%`; end-to-end POC cuts task tokens by `96.6%–98.8%`).
- **Impact:** High · **Priority:** P1 · **Dependencies:** `M2.1` · **Estimate (Fibonacci):** `5`
- **Risks:** Some MCP hosts do not yet render `resources` or `outputSchema` (must remain strictly additive to `tools`).
- **Deliverables:** Refactored `skills/{discover-components,evaluate-stack,author-manifest}/SKILL.md` (`< 600` tokens each + on-demand `references/`); new `skills/compose-architecture/SKILL.md`; MCP `resources/list` + `resources/read` and `outputSchema`; reproducible multi-agent benchmark suite for Codex, Claude Code, and Gemini CLI.
- **Success Metrics:** `>= 80%` end-to-end token reduction across canonical tasks `T1`–`T6` vs `v1.2.0`; `100%` pass on `skill-validator.mjs`.
- **Acceptance Criteria:** All skills pass strict OWASP validation; MCP `resources` and `outputSchema` verified by integration tests; multi-agent benchmark report published.

---

### Milestone M3 (`v1.5.0`) — Universal `1.x` Contracts, Static Knowledge Graph & Reproducible Lockfiles

#### M3.1 — Additive Universal Component, Taxonomy & Blueprint Schema Extensions (`1.x`)
- **Problem:** Manifests lack PURL (`ECMA-427`), version-scoped artifact coordinates/dependencies, structured security posture (`audits[]`, `slsaLevel`, `openssfScorecard`, `sbomFormat`), `airGapCapable` / GPU requirements, upgrade/migration policy, A2A/AsyncAPI contracts, and explicit epistemic labels (`declared | verified | inferred | unknown`); SPDX parser rejects parenthesized expressions and unvalidated `WITH` exceptions.
- **Technical Justification:** Interoperating with PURL, CycloneDX/SPDX, OSV, A2A Agent Cards, and AsyncAPI prevents reinvention while preserving 100% backward compatibility with `v1.0.0` manifests.
- **Evidence:** State-of-the-art standards audit and live SPDX edge-case reproductions (`(Apache-2.0 OR MIT)` rejected; `Apache-2.0 WITH Fake-Exception` accepted).
- **Impact:** Very High · **Priority:** P1 · **Dependencies:** `M2` · **Estimate (Fibonacci):** `8`
- **Risks:** Schema bloat could raise contributor friction unless all additions stay optional and well-documented.
- **Deliverables:** Additive updates to `schemas/v1/{component,blueprint,taxonomy}.schema.json`; new schemas `capabilities.schema.json`, `categories.schema.json`, `graph.schema.json`, `lockfile.schema.json`; full parenthesized SPDX + official exception validation; capability-based optional dependencies (`dependencies.optionalCapabilities[]`).
- **Success Metrics:** `100%` existing `1.0.0` manifests pass with zero modifications; `20/20` installable components emit valid `ECMA-427` PURLs.
- **Acceptance Criteria:** Positive and negative schema/semantic tests cover every new optional field and SPDX expression; `docs/MANIFEST_SPEC.md` updated.

#### M3.2 — Static Typed Knowledge Graph, Capability-Constraint Solver, Wiring Verification & Lockfiles
- **Problem:** Blueprint slot swaps do not verify `wiring[]` protocol compatibility (`io.valkey/valkey → io.nats/nats-server` passes with incompatible `RESP3`); agents cannot resolve stacks directly from functional capability requirements + constraints; resolution plans lack pinned digests/PURLs (no reproducible lockfile); version-scoped dependency backtracking is absent.
- **Technical Justification:** A static typed Knowledge Graph (`registry/v1/graph.json`, `52.5 KB` for the entire catalog) plus a capability-constraint solver and lockfile emitter deliver high-precision architectural planning with zero graph database overhead.
- **Evidence:** Isolated POC 2B & 2C (`135` nodes, `279` typed edges across 10 relations in `52.5 KB`; caught `WIRING_PROTOCOL_MISMATCH` on `Valkey → NATS`; synthesized verified multi-agent stack in `S6`; generated SHA-256 lockfiles in `S1`–`S5`).
- **Impact:** Very High · **Priority:** P1 · **Dependencies:** `M3.1` · **Estimate (Fibonacci):** `13`
- **Risks:** Backtracking solver (PubGrub-lite) must enforce deterministic step limits to prevent exponential blowup on adversarial graphs.
- **Deliverables:** Deterministic `registry/v1/graph.json` projection (10 typed relations with epistemic provenance); `resolveByCapabilities` + automatic `compatibleSubstitutes[]`; blueprint wiring protocol validator; PubGrub-lite version-scoped backtracking resolver; deterministic `kronregistry-lock.json` emitter (`--lock` CLI/SDK/MCP); **ADR-0012**.
- **Success Metrics:** `100%` pass on validation scenarios `S1`–`S10`; `WIRING_PROTOCOL_MISMATCH` caught deterministically; byte-identical lockfile generation across OSes.
- **Acceptance Criteria:** Generated `graph.json` and `kronregistry-lock.json` pass Draft 2020-12 schema validation; ADR-0012 merged into `docs/DECISIONS.md`.

---

### Milestone M4 (`v1.6.0`) — Cryptographic Trust Ladder (`L0–L3`), Agentic Security & TUF-Lite Federation

#### M4.1 — Verification Trust Ladder (`L0–L3`), Anti-Prompt-Injection, Typosquatting & OSV Advisory
- **Problem:** Static reverse-DNS host matching allows adversarial namespace spoofing (`com.google/evil` passes with `0` errors); manifest prose is not scanned for indirect prompt injection (OWASP `ASI01`/`MCP03`) or hidden Unicode; `installCommand` is not audited for `curl | sh` or mutable `:latest` tags; no typosquatting guard or OSV CVE advisory check exists; `release-monitor.mjs` ignores `quay.io/` and `ghcr.io/`.
- **Technical Justification:** Hardens KronRegistry against modern agentic and supply-chain attack vectors while keeping verification evidence-based and non-blocking offline.
- **Evidence:** Live spoof reproduction (`com.google/evil`), OWASP Agentic Top 10 / MCP Top 10 analysis, and `release-monitor.mjs` inspection.
- **Impact:** Critical · **Priority:** P1 · **Dependencies:** `M3` · **Estimate (Fibonacci):** `8`
- **Risks:** Overly aggressive prompt-injection regexes could flag legitimate security tool descriptions (must be tuned with negative/positive test fixtures).
- **Deliverables:** Explicit `L0–L3` trust-level evaluator; verifiable namespace ownership proofs (`github-oidc`, DNS TXT `_kronregistry.<domain>`, `/.well-known/kronregistry-ownership.json`); static anti-prompt-injection + invisible-Unicode + `installCommand` safety linter; typosquatting distance checker; weekly read-only OSV advisory workflow (`api.osv.dev`); `quay.io`/`ghcr.io` support in `release-monitor.mjs`.
- **Success Metrics:** `100%` of `15+` adversarial security test cases rejected; `0` false positives across the real catalog.
- **Acceptance Criteria:** Adversarial security test suite passes in CI; `SECURITY.md` and `docs/GOVERNANCE.md` updated with `L0–L3` definitions.

#### M4.2 — Signed TUF-Lite Static Federation, Revocations & Offline Mirroring
- **Problem:** Federated loading (`federation.mjs`) lacks cryptographic integrity verification, revocation handling, request timeouts, payload size caps, conditional `ETag` caching, `manifest.id === summary.id` parity checks, blueprint federation, and offline mirror bundling.
- **Technical Justification:** Adopting a TUF-lite static metadata pattern (`root.json`, `timestamp.json`, `snapshot.json`, `revocations.json`) with Sigstore bundles secures decentralized registries against tampering, rollback, and freeze attacks at `$0` server cost.
- **Evidence:** Code audit of `src/application/federation.mjs` and CNCF TUF / Sigstore reference specifications.
- **Impact:** High · **Priority:** P1 · **Dependencies:** `M4.1` · **Estimate (Fibonacci):** `13`
- **Risks:** Root key rotation requires clear offline key-management governance documentation.
- **Deliverables:** TUF-lite static metadata schemas and builder; CI Sigstore bundle signing for static snapshots; hardened `federation.mjs` (`AbortSignal.timeout`, byte limits, bounded concurrency, `ETag`/`304`, freshness & ID parity checks, federated blueprints, `revocations.json` enforcement); `kronregistry mirror` offline bundle CLI; **ADR-0013**.
- **Success Metrics:** Unchanged federated sync executes `0` manifest GETs (`304 Not Modified`); expired/tampered snapshots and revoked components are quarantined `100%` of the time; offline mirror passes validation without network access.
- **Acceptance Criteria:** End-to-end federation fault, tamper, revocation, and offline-mirror tests pass in CI; ADR-0013 recorded in `docs/DECISIONS.md`.

---

### Milestone M5 (`v1.7.0`) — Tier 1 Static Sharding (`500` → `100K+`) & Web Explorer v2

#### M5.1 — Static Sharded Inverted/Columnar Index, Sparse Graph & Schema Validator Optimization
- **Problem:** Monolithic `search-index.json` reaches `2.29 MB` pretty at `1K` components and `210 MB` (`p95 = 765 ms`) at `100K`; `validator.mjs` recompiles regular expressions on every invocation.
- **Technical Justification:** Proved empirically by `bench-scale.mjs`: static CDN sharding scales cleanly to `1,000,000` components (`0.0024 ms` p50 query, `16.6 KB` Brotli capability shards, `2.5 s` build) with zero database infrastructure.
- **Evidence:** Synthetic architectural scale benchmarks (`100`–`1,000,000` components, Node.js `v24.15.0`).
- **Impact:** High · **Priority:** P2 · **Dependencies:** `M3` · **Estimate (Fibonacci):** `8`
- **Risks:** Keeping Tier 0 and Tier 1 projections byte-deterministic and strictly synchronized.
- **Deliverables:** Memoized regex cache in `src/schema/validator.mjs`; optional minified `.min.json` outputs; Tier 1 static shard compiler (`registry/v1/shards/{cap,tok,meta,adj}/*`, auto-enabled above `500` components or via flag); reproducible `npm run bench` architectural stress harness.
- **Success Metrics:** `10,000`-component build `< 1 s`, query p50 `< 1 ms`, schema validation `>= 3x` faster than `v1.2.0`.
- **Acceptance Criteria:** Deterministic shard parity tests pass; benchmark suite runs reproducibly offline.

#### M5.2 — Static Web Explorer v2 (Lazy Loading, Full Facets & Interactive Blueprint Slot Playground)
- **Problem:** `portal/app.js` fetches all 4 projections eagerly on first load, exposes only 4 of 8 available search facets, lacks BM25 ranking parity, and cannot test blueprint slot substitutions or export lockfiles interactively.
- **Technical Justification:** Elevates human discoverability and makes multi-provider slot neutrality visually demonstrable at `$0/month` on GitHub Pages.
- **Evidence:** Code audit of `index.html` and `portal/app.js`.
- **Impact:** Medium-High · **Priority:** P2 · **Dependencies:** `M2`, `M3` · **Estimate (Fibonacci):** `5`
- **Risks:** Expanded client-side UI must strictly preserve WCAG AA accessibility, `<noscript>` fallback, zero external CDNs, and zero `innerHTML`.
- **Deliverables:** Lazy-loaded tab data fetching; capability, protocol, runtime, platform, distribution, and trust-level filters; client-side blueprint slot-swapper with wiring verification badges and `kronregistry-lock.json` download.
- **Success Metrics:** Initial page payload reduced by `>= 50%`; zero external network requests; WCAG structural & keyboard tests green.
- **Acceptance Criteria:** Extended `tests/portal-accessibility.test.mjs` and `npm run smoke` pass cleanly.

---

### Milestone M6 (`v1.8.0`) — Open Standard Conformance, Multi-Language SDKs & Ecosystem Validation

#### M6.1 — Neutral Open Specification, Conformance Test Kit, Python/Go Stdlib SDKs & Contributor Automation
- **Problem:** Independent registries lack an automated conformance test suite; Python and Go ecosystems lack lightweight native clients; authoring verified manifests manually has high friction.
- **Technical Justification:** Lowering contributor and consumer friction across major infrastructure/AI ecosystems drives organic, vendor-neutral adoption.
- **Evidence:** Open-source adoption analysis and ecosystem interoperability audit.
- **Impact:** High · **Priority:** P2 · **Dependencies:** `M4` · **Estimate (Fibonacci):** `13`
- **Risks:** Multi-language SDK surface drift (mitigated by shared JSON Conformance Test Kit vectors).
- **Deliverables:** Standalone vendor-neutral `SPECIFICATION.md` + `kronregistry conformance` CLI + JSON test vectors; `kronregistry scaffold --from-github` verified draft generator; stdlib-only Python and Go read-only clients; verified 1-step integration guides for Codex, Claude Code, Gemini CLI, Cursor, and VS Code.
- **Success Metrics:** Node, Python, and Go clients pass `100%` of conformance test vectors; manifest PR scaffolding time `< 5 min`.
- **Acceptance Criteria:** Cross-language conformance matrix passes in CI; multi-agent comparative evaluation report published.

#### M6.2 — Kron Ecosystem & External Multi-Provider Validation Laboratory
- **Problem:** Only `6/13` Kron projects are registered (`2` `in-development`), and `0` third-party-namespaced blueprints exist yet.
- **Technical Justification:** Validating Kron-only, bidirectional Kron↔External swaps, and 100% non-Kron stacks proves universal interoperability and zero vendor lock-in.
- **Evidence:** Verified POC scenarios `S1`–`S6` and real catalog inventory audit.
- **Impact:** High · **Priority:** P2 · **Dependencies:** `M3`, verified upstream releases · **Estimate (Fibonacci):** `8`
- **Risks:** Pressure to onboard unreleased projects prematurely (mitigated by strict evidence-over-fabrication policy).
- **Deliverables:** Honest promotion of `KronLLM` and `KronMCP` once tagged releases exist; evidence-gated onboarding of additional verified Kron and community components/blueprints (event-driven, multi-agent, scientific); full automated 12-scenario validation suite (`S1`–`S12`) including read-only external orchestrator lockfile consumption.
- **Success Metrics:** `12/12` validation scenarios passing; `>= 3` external-namespace blueprints; `0` claims lacking primary HTTPS evidence.
- **Acceptance Criteria:** Complete `npm run quality` gate green across all 3 OSes; zero runtime or schema coupling to KronForge or BLANDSKRON products.

---

## Governance Invariants

1. **Zero-server static fallback:** Static JSON endpoints and the static Web Catalog Explorer must always remain 100% functional with zero required backend or database.
2. **Evidence over fabrication:** No invented versions, capabilities, dependencies, or external security audits; every upstream release update is human-reviewed and distinguishes `declared`, `verified`, `inferred`, and `unknown`.
3. **Provider & ecosystem neutrality:** Zero mandatory coupling to Kron products, KronForge, or any cloud vendor; third-party namespaces work identically to first-party entries and ranking never favors vendor namespaces.
4. **Read-only discovery boundary:** Manifests and blueprints are untrusted declarative metadata, never execution authority; external provisioning requires explicit human confirmation.
5. **Schema stability:** Additive evolution stays within `schemas/v1/`; breaking contract revisions require a new major directory (`schemas/v2/`) and an ADR entry in [docs/DECISIONS.md](docs/DECISIONS.md).

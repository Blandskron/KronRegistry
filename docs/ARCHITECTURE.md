# KronRegistry Architecture

KronRegistry is a **static-first, zero-database, provider-neutral, Agent-First component registry** built on open JSON standards and GitHub Pages-compatible distribution.

---

## 1. Architectural Style and Standards Alignment

KronRegistry separates **canonical source definitions** from **generated static projections** and **delegates binary artifact transport** to existing upstream registries rather than duplicating container layers, npm tarballs, or Python wheels:

| Upstream Standard | Pattern Adopted by KronRegistry | What KronRegistry Avoids |
|---|---|---|
| **OCI / Docker Hub** | Immutable SemVer tags/digests (`sha256:`), target `platforms` (`linux/amd64`, `linux/arm64`), and `registryType: "oci"` coordinates. | Hosting container blobs or `/v2/` push endpoints. |
| **npm Registry** | Two-tier discovery (lightweight abbreviated `registry/v1/index.json` + on-demand full `manifest.json`), `latest` vs `latestStable`, SemVer 2.0.0, SPDX licenses. | Duplicating tarball storage. |
| **PyPI (PEP 658 / 691)** | Pure static CDN-servable JSON files, explicit runtime bounds (`requires-python`), `yanked` version markers, multi-package sets. | Always-on index databases. |
| **MCP Registry (`server.json`)** | Globally unique reverse-DNS IDs (`<namespace>/<slug>`), `packages[]` + `remotes[]` separation, reverse-DNS `extensions` slots, namespace ownership rules. | Central vendor lock-in. |

```mermaid
flowchart TD
  subgraph Canonical["Canonical Sources (Git-Versioned Single Source of Truth)"]
    SCH["schemas/v1/*.schema.json\n(10 JSON Schema Draft 2020-12 Contracts)"]
    TAX["catalog/v1/taxonomy.json\n(Categories & Capabilities)"]
    MAN["catalog/v1/components/<ns>/<name>/manifest.json\n(Component Manifests)"]
    BLP["catalog/v1/blueprints/<ns>/<name>/blueprint.json\n(Capability-Slot Blueprints)"]
    SKL["skills/*/SKILL.md\n(Portable Agent Skills)"]
  end

  subgraph Engine["Zero-Dependency Node.js 24 Engine (SOLID Layers)"]
    VAL["src/schema + src/domain\n(Validator, SemVer, Rules, Skills, Verification)"]
    BLD["src/application\n(Builder, Search, Resolver, Blueprints, Federation, Audits)"]
    SDK["src/index.mjs + types/index.d.ts + scripts/cli.mjs\n(Programmatic ESM SDK, TypeScript Types & Unified CLI)"]
    SRV["src/mcp + src/api\n(Read-Only MCP stdio & Optional OpenAPI HTTP Server)"]
  end

  subgraph Surface["Static Public Surface (GitHub Pages / Any Static CDN)"]
    WEB["index.html & portal/\n(Static-First Accessible Explorer)"]
    WK[".well-known/kronregistry.json & llms.txt"]
    PROJ["registry/v1/{index,search-index,compatibility,blueprints,capabilities,categories}.json"]
    OAPI["api/v1/openapi.json"]
  end

  subgraph Consumers["Consumers (Read-Only)"]
    AG["AI Coding Agents\n(Static HTTP, MCP stdio, Agent Skills)"]
    DEV["Developers & External Registries\n(Web Portal, CLIs, Federation)"]
    EXT["Upstream Registries\n(OCI, npm, PyPI, GitHub Releases)"]
  end

  SCH --> VAL
  TAX --> VAL
  MAN --> VAL
  BLP --> VAL
  SKL --> VAL
  TAX --> BLD
  MAN --> BLD
  BLP --> BLD
  BLD --> WK
  BLD --> PROJ
  BLD --> SDK
  BLD --> SRV
  WK --> AG
  PROJ --> AG
  SKL --> AG
  SRV --> AG
  WEB --> DEV
  PROJ --> DEV
  SDK --> DEV
  OAPI --> DEV
  MAN -. "delegated install" .-> EXT
```

### Key Architectural Properties

- **Single Source of Truth:** Every component lives in `catalog/v1/components/<namespace>/<name>/manifest.json` and every blueprint lives in `catalog/v1/blueprints/<namespace>/<name>/blueprint.json`, preventing merge conflicts across unrelated contributions.
- **Two-Tier Discovery:** Consumers fetch lightweight projections (`index.json`, `capabilities.json`, `search-index.json`, `blueprints.json`) to filter candidates, then fetch only selected canonical manifests—minimizing latency and AI context tokens.
- **Byte-for-Byte Determinism:** Projections contain zero wall-clock timestamps and sort all keys and arrays deterministically, enabling strict `git diff --exit-code` parity enforcement in CI.

---

## 2. Static HTTP / GitHub Pages URL Contract

When hosted on GitHub Pages (with `.nojekyll` and `include-hidden-files: true` on `_site` so `.well-known/` is preserved), every public artifact maps 1:1 to a stable, cacheable static URL:

| Surface | Path | Purpose |
|---|---|---|
| Web Catalog Explorer | `/index.html`, `/portal/{styles.css,app.js}` | Accessible static-first browser explorer (zero external CDN, zero `innerHTML`) |
| OpenAPI 3.1.0 Contract | `/api/v1/openapi.json` | Machine contract for the optional stateless read-only HTTP API |
| Discovery document | `/.well-known/kronregistry.json` | RFC 8615 static entry point exposing endpoints & schemas |
| Agent root map | `/llms.txt` | Concise Markdown summary linking endpoints, components, and blueprints |
| Compact catalog index | `/registry/v1/index.json` | Abbreviated catalog cards for minimal token consumption |
| Static search index | `/registry/v1/search-index.json` | Normalized lexical tokens and multi-facet discovery counts |
| Compatibility matrix | `/registry/v1/compatibility.json` | Precomputed dependency, integration, incompatibility, and platform matrix |
| Application blueprints index | `/registry/v1/blueprints.json` | Reusable capability-slot reference architectures |
| Capabilities & categories | `/registry/v1/{capabilities,categories}.json` | Inverted capability and category-grouped indexes |
| Controlled taxonomy | `/catalog/v1/taxonomy.json` | Canonical category and capability vocabulary |
| Canonical manifests & blueprints | `/catalog/v1/{components,blueprints}/{ns}/{name}/{manifest,blueprint}.json` | Full normative component and blueprint contracts |
| JSON Schemas | `/schemas/v1/*.schema.json` | 10 Draft 2020-12 contract schemas |

---

## 3. SOLID Modular Code Structure (`src/` & `scripts/`)

All runtime tooling uses standard **Node.js >= 24 ESM** with **zero third-party runtime dependencies** ([ADR-0003](DECISIONS.md#adr-0003), [ADR-0011](DECISIONS.md#adr-0011)):

| Module | Layer | Responsibility | Dependencies |
|---|---|---|---|
| `src/config/paths.mjs` | Configuration | Canonical registry metadata and path factory (`createRegistryPaths`) | `node:path` |
| `src/io/json-store.mjs` | Infrastructure / I/O | Deterministic manifest/blueprint/skill discovery and JSON/text I/O | `node:fs/promises`, `node:path`, `paths` |
| `src/schema/validator.mjs` | Schema Engine | Pure JSON Schema Draft 2020-12 subset validator | None (pure JS) |
| `src/domain/semver.mjs` | Domain | Strict SemVer 2.0.0 parsing and precedence comparison | None (pure JS) |
| `src/domain/semver-range.mjs` | Domain | SemVer/PEP 440-compatible range parsing, satisfaction, and `maxSatisfying` | `semver` |
| `src/domain/rules.mjs` | Domain | Composable component semantic rules (path parity, taxonomy, versioning honesty, range syntax, freshness, cycle detection) | `semver`, `semver-range` |
| `src/domain/blueprint-rules.mjs` | Domain | Blueprint semantic rules (path parity, slot capabilities, installability/maturity honesty, wiring, freshness) | `semver-range` |
| `src/domain/skill-validator.mjs` | Domain | Open Agent Skills front matter, line budget, least-privilege `allowed-tools`, and OWASP remote-script validator | `node:path` |
| `src/domain/verification-rules.mjs` | Domain | Namespace ownership, OSI SPDX license allowlist, and SHA-256/SHA-512 provenance digest verification | None (pure JS) |
| `src/application/query-engine.mjs` | Application | Deterministic lexical tokenization, multi-facet filtering, and ranked search over `search-index.json` | `config`, `io` |
| `src/application/resolver.mjs` | Application | Transitive topological dependency resolution, conflict detection, and platform/service aggregation | `config`, `domain`, `builder` |
| `src/application/blueprint-resolver.mjs` | Application | Evaluates blueprints and custom/third-party slot overrides against capabilities and resolver | `config`, `builder`, `resolver` |
| `src/application/federation.mjs` | Application | Fault-isolated multi-registry static federation loader with subpath-safe SSRF fencing and namespace isolation | `config`, `io`, `schema`, `domain` |
| `src/application/freshness-auditor.mjs` | Application | Verification freshness age classification and optional live HTTPS reachability auditor | `builder` |
| `src/application/release-monitor.mjs` | Application | Advisory read-only upstream release drift detector (Docker Hub/OCI, PyPI, npm, GitHub Releases) | `semver`, `builder` |
| `src/application/smoke-checker.mjs` | Application | Loopback HTTP static server verifier mirroring GitHub Pages public paths (portal, OpenAPI, JSON) | `node:http`, `node:fs/promises`, `config` |
| `src/application/registry-builder.mjs` | Application | Deterministic generation of all static projections and `llms.txt` | `config`, `io`, `query-engine` |
| `src/application/registry-validator.mjs` | Application | Orchestrates schema validation, semantic rules, blueprint resolution, skill conformance, OpenAPI, and parity checks | `config`, `io`, `schema`, `domain`, `builder`, `blueprint-resolver` |
| `src/index.mjs` & `types/index.d.ts` | Public SDK Interface | Zero-dependency programmatic ESM SDK (`searchCatalog`, `listComponents`, `getComponent`, `listCapabilities`, `listBlueprints`, `resolveStack`, `resolveBlueprint`, plus full engine exports) and bundled TypeScript types | `config`, `io`, `schema`, `domain`, `application` |
| `src/api/http-server.mjs` | HTTP API Interface | Optional stateless read-only OpenAPI 3.1.0 HTTP server (`ETag`/`304`, CSP, RFC 9457, static fallback) | `node:http`, `node:crypto`, `config`, `io`, `application` |
| `src/mcp/{data-source,tools,server}.mjs` | MCP Interface | Zero-dependency read-only JSON-RPC 2.0 `stdio` MCP server (local & SSRF-safe remote static sources) | `config`, `io`, `schema`, `application` |
| `scripts/cli.mjs` & `scripts/*.mjs` | CLI Entry Points | Unified `kronregistry` CLI plus dedicated wrappers (`build`, `validate`, `search`, `resolve`, `blueprint`, `mcp-server`, `api-server`, `federate`, `freshness-report`, `check-upstream`, `verify-submission`, `smoke-site`) | `application`, `api`, `mcp` |
| `examples/federation.example.json` | Reference Config | Schema-validated multi-registry static federation example exercised in `tests/federation.test.mjs` | `federation.schema.json` |

### SOLID Alignment

- **Single Responsibility:** Schema evaluation, SemVer arithmetic, semantic policy rules, filesystem I/O, and transport adapters (`mcp`, `api`, `scripts`) live in isolated modules.
- **Open/Closed:** New validation rules are composable functions returning `{ errors, warnings }`; reverse-DNS `extensions` and capability slots support third-party innovation without modifying core code.
- **Dependency Inversion:** Orchestrators accept injected paths, metadata, `fetch`, and reference dates so all unit, federation, and third-party fixture tests run deterministically offline.

---

## 4. Independence Boundaries

- **Independent of KronForge:** Zero build-time, runtime, or schema references to KronForge exist under `src/` or `scripts/` (verified automatically by `tests/blueprint-resolver.test.mjs`). Interoperability is strictly declarative over static HTTPS URLs (see [docs/AGENT_GUIDE.md](AGENT_GUIDE.md#5-external-orchestrator-interoperability-non-normative)).
- **Independent of the Kron Ecosystem:** Third-party catalogs with zero `cl.blandskron/*` entries build, validate, and federate identically (verified in `tests/registry-builder.test.mjs` and `tests/federation.test.mjs`).
- **Independent of Hosting Provider:** Any static HTTP server, S3/R2 bucket, Cloudflare Pages, or air-gapped local checkout serves the exact same tree without server code.

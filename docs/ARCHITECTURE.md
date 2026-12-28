# KronRegistry Architecture

KronRegistry is designed as a **static-first, zero-database, provider-neutral, Agent-First component registry** built on open JSON standards and GitHub Pages-compatible distribution.

---

## 1. Architectural Style and Data Flow

KronRegistry separates **canonical source definitions** from **generated static projections**, borrowing the abbreviated-index model from npm packuments, the static JSON repository model from PyPI PEP 691, the manifest/package separation from the MCP Registry, and immutable version references from OCI/Docker Hub.

```mermaid
flowchart TD
  subgraph Canonical["Canonical Sources (Git-Versioned Single Source of Truth)"]
    SCH["schemas/v1/*.schema.json\n(JSON Schema Draft 2020-12)"]
    TAX["catalog/v1/taxonomy.json\n(Categories & Capabilities)"]
    MAN["catalog/v1/components/<namespace>/<name>/manifest.json\n(Component Manifests)"]
  end

  subgraph Engine["Zero-Dependency Node.js 24 Engine (SOLID Layers)"]
    VAL["src/schema/validator.mjs\n+ src/domain/rules.mjs"]
    BLD["src/application/registry-builder.mjs"]
  end

  subgraph Projections["Deterministic Static Projections (GitHub Pages / CDN)"]
    WK[".well-known/kronregistry.json"]
    IDX["registry/v1/index.json"]
    SRCH["registry/v1/search-index.json"]
    COMP["registry/v1/compatibility.json"]
    CAP["registry/v1/capabilities.json"]
    CAT["registry/v1/categories.json"]
    LLM["llms.txt"]
  end

  subgraph Consumers["Consumers (Read-Only HTTP GET & Local CLIs)"]
    AG["AI Coding Agents\n(Codex, Claude Code, Gemini)"]
    DEV["Developers & CLIs\n(search, resolve, smoke)"]
    EXT["Upstream Registries\n(OCI, npm, PyPI, GitHub)"]
  end

  SCH --> VAL
  TAX --> VAL
  MAN --> VAL
  TAX --> BLD
  MAN --> BLD
  BLD --> WK
  BLD --> IDX
  BLD --> SRCH
  BLD --> COMP
  BLD --> CAP
  BLD --> CAT
  BLD --> LLM
  WK --> AG
  IDX --> AG
  SRCH --> AG
  COMP --> AG
  CAP --> AG
  MAN --> AG
  LLM --> AG
  SRCH --> DEV
  COMP --> DEV
  MAN -. "delegated install" .-> EXT
```

### Key Architectural Properties

- **Single Source of Truth:** Every component lives in exactly one canonical file at `catalog/v1/components/<namespace>/<name>/manifest.json`. Pull requests touching different components never conflict on a monolithic catalog file.
- **Two-Tier Discovery:** Consumers fetch a single lightweight file (`registry/v1/index.json` or `registry/v1/capabilities.json`) to filter candidates, then fetch only the selected full `manifest.json` files—minimizing latency and AI agent context token usage.
- **No Artifact Duplication:** KronRegistry never stores container layers, npm tarballs, or Python wheels. Manifests reference canonical coordinates in Docker Hub/OCI, npm, PyPI, or GitHub Releases.
- **Byte-for-Byte Determinism:** Projections contain zero wall-clock timestamps and sort all keys/arrays deterministically, enabling strict `git diff --exit-code` parity enforcement in CI.

---

## 2. Static HTTP / GitHub Pages URL Contract

When hosted on GitHub Pages (with `.nojekyll` disabling Jekyll filtering of `.well-known/`), every file maps 1:1 to a stable, cacheable static URL:

| Surface | Path | Purpose |
|---|---|---|
| Web Catalog Explorer | `/index.html`, `/portal/{styles.css,app.js}` | Accessible static-first browser explorer (zero external CDN, zero `innerHTML`) |
| OpenAPI 3.1.0 Contract | `/api/v1/openapi.json` | Machine contract for optional stateless read-only HTTP API |
| Discovery document | `/.well-known/kronregistry.json` | RFC 8615 static entry point exposing endpoints & schemas |
| Agent root map | `/llms.txt` | Human & LLM-readable summary linking all endpoints and components |
| Compact catalog index | `/registry/v1/index.json` | Abbreviated catalog cards for fast filtering |
| Static search index | `/registry/v1/search-index.json` | Normalized lexical tokens and multi-facet discovery counts |
| Compatibility matrix | `/registry/v1/compatibility.json` | Precomputed dependency, integration, incompatibility, and platform matrix |
| Application blueprints index | `/registry/v1/blueprints.json` | Reusable capability-slot reference architectures |
| Capabilities index | `/registry/v1/capabilities.json` | Inverted index (`capabilityId -> components[]`) |
| Categories index | `/registry/v1/categories.json` | Category-grouped catalog view |
| Controlled taxonomy | `/catalog/v1/taxonomy.json` | Canonical category and capability vocabulary |
| Component manifest | `/catalog/v1/components/{namespace}/{name}/manifest.json` | Full normative component contract |
| Application blueprint | `/catalog/v1/blueprints/{namespace}/{name}/blueprint.json` | Full declarative capability-slot architecture blueprint |
| JSON Schemas | `/schemas/v1/{component,taxonomy,index,discovery,search-index,compatibility,resolution-plan,blueprint,blueprints,federation}.schema.json` | Draft 2020-12 contract schemas |

---

## 3. SOLID Modular Code Structure (`src/` & `scripts/`)

The validation and build toolchain follows strict layer boundaries with **zero external runtime dependencies** (Node.js >= 24 ESM):

| Module | Layer | Responsibility | Dependencies |
|---|---|---|---|
| `src/config/paths.mjs` | Configuration | Canonical registry metadata and path factory (`createRegistryPaths`) | `node:path` |
| `src/io/json-store.mjs` | Infrastructure / I/O | Deterministic manifest discovery and JSON/text file read/write | `node:fs/promises`, `node:path`, `paths` |
| `src/schema/validator.mjs` | Schema Engine | Pure JSON Schema Draft 2020-12 subset validator | None (pure JS) |
| `src/domain/semver.mjs` | Domain | Strict SemVer 2.0.0 parsing and precedence comparison | None (pure JS) |
| `src/domain/semver-range.mjs` | Domain | SemVer/PEP 440-compatible range parsing, satisfaction, and `maxSatisfying` | `semver` only |
| `src/domain/rules.mjs` | Domain | Composable semantic rules (path parity, taxonomy, versioning honesty, range syntax, freshness, cycle detection) | `semver`, `semver-range` |
| `src/domain/blueprint-rules.mjs` | Domain | Blueprint semantic rules (path parity, slot capabilities, installability/maturity honesty, wiring, freshness) | `semver-range` |
| `src/domain/skill-validator.mjs` | Domain | Open Agent Skills front matter, line budget, least-privilege `allowed-tools`, and OWASP remote-script validator | `node:path` |
| `src/domain/verification-rules.mjs` | Domain | Namespace ownership, OSI SPDX license allowlist, and SHA-256/SHA-512 provenance digest verification | None (pure JS) |
| `src/application/query-engine.mjs` | Application | Deterministic lexical tokenization, multi-facet filtering, and ranked search over `search-index.json` | `config`, `io` |
| `src/application/resolver.mjs` | Application | Transitive topological dependency resolution, conflict detection, and platform/service aggregation | `config`, `domain`, `builder` |
| `src/application/blueprint-resolver.mjs` | Application | Evaluates blueprints and custom/third-party slot overrides against capabilities and Cycle 3 resolver | `config`, `builder`, `resolver` |
| `src/application/federation.mjs` | Application | Fault-isolated multi-registry static federation loader with namespace fencing and priority resolution | `config`, `io`, `schema`, `domain` |
| `src/application/freshness-auditor.mjs` | Application | Verification freshness age classification and optional live HTTPS reachability auditor | `builder` |
| `src/application/release-monitor.mjs` | Application | Advisory read-only upstream release drift detector (Docker Hub/OCI, PyPI, npm, GitHub Releases) | `semver`, `builder` |
| `src/application/smoke-checker.mjs` | Application | Loopback HTTP static server verifier mirroring GitHub Pages public paths (portal, OpenAPI, JSON) | `node:http`, `node:fs/promises`, `config` |
| `src/application/registry-builder.mjs` | Application | Deterministic generation of all 8 static projections & `llms.txt` | `config`, `io`, `query-engine` |
| `src/application/registry-validator.mjs` | Application | Orchestrates schema validation + semantic rules + blueprint resolver + skill conformance + OpenAPI + parity checks | `config`, `io`, `schema`, `domain`, `builder`, `blueprint-resolver` |
| `src/api/http-server.mjs` | HTTP API Interface | Stateless read-only OpenAPI 3.1.0 HTTP server (`ETag`/`304`, CSP, RFC 9457, static fallback) | `node:http`, `node:crypto`, `config`, `io`, `application` |
| `src/mcp/{data-source,tools,server}.mjs` | MCP Interface | Zero-dependency read-only JSON-RPC 2.0 `stdio` MCP server (local & SSRF-safe remote static sources) | `config`, `io`, `schema`, `application` |
| `scripts/{build,validate,search,resolve,blueprint,mcp-server,api-server,federate,freshness-report,check-upstream,verify-submission,smoke-site}.mjs` | CLI Entry Points | Thin executable wrappers with human, Markdown, and `--json` outputs | `application`, `api`, `mcp` |

### SOLID Alignment

- **Single Responsibility:** Schema evaluation, SemVer arithmetic, semantic policy rules, filesystem I/O, and CLI formatting live in distinct modules.
- **Open/Closed:** New validation rules are added as independent functions in `src/domain/rules.mjs` returning `{ errors, warnings }`; new component types or reverse-DNS extensions do not require modifying core orchestration.
- **Dependency Inversion:** `buildRegistryProjections(rootDir, options)` and `validateRegistry(rootDir, options)` accept injected root directories, metadata, and reference dates, allowing isolated unit and third-party fixture testing without touching live repo files.

---

## 4. Independence Boundaries

- **Independent of KronForge:** KronRegistry has zero build-time, runtime, or schema dependencies on KronForge. Future integration (Cycle 4) is strictly declarative over static HTTP URLs.
- **Independent of the Kron Ecosystem:** Removing all `cl.blandskron/*` components and registering only third-party namespaces (`org.example/*`, `com.acme/*`) continues to build, validate, and pass tests (verified directly in `tests/registry-builder.test.mjs`).
- **Independent of Hosting Provider:** Although GitHub Pages is the default static host, any static web server, S3/R2 bucket, Cloudflare Pages, or air-gapped filesystem mirror can serve the exact same tree without server code.

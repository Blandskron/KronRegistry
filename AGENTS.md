# AGENTS.md — Operating Instructions for AI Coding Agents

> This file governs agents **modifying KronRegistry**. If you are an agent **consuming KronRegistry** to discover or evaluate components for another project, read [`llms.txt`](llms.txt) and [`docs/AGENT_GUIDE.md`](docs/AGENT_GUIDE.md) instead.

## Scope and Governance

- **Current status:** Release `v1.3.0` live across GitHub Pages, npm (`@blandskron/kronregistry` via OIDC Trusted Publishing + Sigstore provenance), GHCR (`ghcr.io/blandskron/kronregistry:1.3.0`), and the Official MCP Registry (`io.github.Blandskron/kronregistry`) — `26` verified components across `21` namespaces (`24` installable covering all `10/10` categories with `24/24` verified SHA-256 digests), `11` multi-provider blueprints, `41` active capabilities, static Knowledge Graph, TUF-lite `snapshot.json`/`revocations.json`, Open Registry Specification v1.0 conformance suite, zero-dependency ESM SDK + TypeScript types + Python/Go stdlib clients + unified CLI (`kronregistry`); active branches are `main` and `develop`.
- **Maintenance rule:** Keep static JSON endpoints (`/.well-known/kronregistry.json`, `llms.txt`, `registry/v1/*`, `catalog/v1/*`) 100% functional as a zero-server fallback. Never introduce managed databases or paid cloud dependencies without crossing the adoption thresholds in [`ROADMAP.md`](ROADMAP.md) and adding a new ADR.
- **Language:** English is the primary language for all code, schemas, manifests, tests, CI workflows, and public documentation.
- **Independence:** KronRegistry must remain provider-neutral, independent of KronForge, and free of mandatory dependencies on the Kron ecosystem. Third-party namespaces (e.g., `org.example/component`) must always work identically to first-party entries.
- **Repository boundaries:** Never modify external repositories, never push to remotes, and never publish tags, packages, or releases without explicit authorization.

## Mandatory Reading Order

Before changing schemas, manifests, or tooling:

1. [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)
2. [`docs/MANIFEST_SPEC.md`](docs/MANIFEST_SPEC.md)
3. [`ROADMAP.md`](ROADMAP.md)
4. [`docs/DECISIONS.md`](docs/DECISIONS.md)

## Non-Negotiable Rules

### 1. Evidence Over Fabrication

- **Never invent** versions, capabilities, dependencies, compatibility matrices, release dates, or external security audits.
- Every claim in a component manifest must be verified directly against its official repository and/or upstream package registry (Docker Hub/OCI, npm, PyPI, GitHub Releases) and cited in `governance.validation.evidence`.
- Components under construction with no usable release must set `lifecycle: "in-development"`, `versioning.latest: null`, `versioning.latestStable: null`, `distribution.installable: false`, and `governance.validation.status: "provisional"` (or `"unverified"`).
- Never update `governance.validation.verifiedAt` without re-verifying the upstream primary sources.

### 2. Canonical Sources vs. Generated Projections

- **Canonical sources** live under `schemas/v1/` and `catalog/v1/`.
- **Generated projections** (`registry/v1/index.json`, `registry/v1/capabilities.json`, `registry/v1/categories.json`, `registry/v1/search-index.json`, `registry/v1/compatibility.json`, `registry/v1/blueprints.json`, `registry/v1/graph.json`, `registry/v1/snapshot.json`, `registry/v1/revocations.json`, `.well-known/kronregistry.json`, and `llms.txt`) must **never** be hand-edited. Always edit canonical sources and run `npm run build`.
- Generated outputs must remain byte-for-byte deterministic (no wall-clock timestamps or unsorted iteration order).

### 3. Modularity & Zero-Dependency Quality Gate

- Runtime tooling under `src/` and `scripts/` uses standard Node.js >= 24 ESM with **zero** third-party runtime dependencies ([ADR-0003](docs/DECISIONS.md#adr-0003)).
- Respect layer separation:
  - `src/schema/` is pure (no filesystem I/O, no domain coupling).
  - `src/domain/` contains pure domain logic (SemVer, validation rules) with no filesystem I/O.
  - `src/io/` handles filesystem access.
  - `src/application/` orchestrates projections and validation using injected paths/options.
  - `src/index.mjs` and `types/index.d.ts` expose the public zero-dependency ESM SDK surface.
- Any architectural departure requires appending an ADR entry to [`docs/DECISIONS.md`](docs/DECISIONS.md).

### 4. Security & Supply Chain

- Manifests are **declarative metadata**, never executable instructions. Never fetch or execute remote scripts during validation or build.
- Pin all GitHub Actions in `.github/workflows/` to verified full commit SHAs with minimal `permissions: contents: read`.
- Only HTTPS URLs are permitted for external links in manifests.

## Commands

Requires Node.js >= 24:

```bash
npm run build                        # Regenerate static projections and llms.txt
npm run validate -- --strict         # Validate schemas, semantic rules, freshness, and parity
npm run validate:json -- --strict    # Machine-readable validation diagnostics
npm run search -- --json             # Query static search index with multi-facet filters
npm run resolve -- <id> --json       # Resolve dependencies, constraints, and compatibility (--lock)
npm run blueprint -- --list --json   # List or evaluate capability-slot application blueprints (--lock)
npm run compose -- -c <cap> --json   # Synthesize a provider-neutral stack & lockfile from capabilities
npm run mcp                          # Start read-only stdio MCP server (local or --remote <https-url>)
npm run api                          # Start stateless read-only HTTP API & Web Portal (127.0.0.1:8787)
npm run federate -- <cfg.json>       # Load and verify a multi-registry federated catalog
npm run mirror -- -c <cfg> -o <dir>  # Mirror a verified federated catalog into an air-gapped bundle
npm run osv:audit -- --markdown      # Advisory read-only OSV.dev vulnerability audit by PURL
npm run conformance                  # Run Open Registry Specification v1.0 conformance suite
npm run scaffold -- --from-github <o/r> # Generate honest provisional manifest draft from GitHub
npm run bench -- --json              # Run live + synthetic architectural scale benchmark suite
npm run verify:submission -- <file>  # Verify namespace ownership, SPDX license, and digests
npm run freshness -- --markdown      # Audit verification freshness across components and blueprints
npm run upstream -- --markdown       # Advisory upstream release drift check (never auto-merges)
npm run smoke                        # Verify static HTTP surface via local loopback server
npm test                             # Run all unit and integration tests
npm run quality                      # Run validate (--strict) + test + smoke
node scripts/cli.mjs --help          # Unified kronregistry CLI (published as npx @blandskron/kronregistry)
```

## Definition of Done for Any Change

1. All affected canonical files updated and `npm run build` executed.
2. `npm run validate -- --strict` exits `0` with zero errors and zero warnings.
3. `npm test` passes completely, including new negative/positive tests for added rules or schemas.
4. Relevant documentation (`README.md`, `docs/`, `CHANGELOG.md`, `ROADMAP.md`) updated in the same change.

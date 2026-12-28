# KronRegistry Roadmap

Single unified roadmap for **KronRegistry** — an open-source, provider-neutral, Agent-First infrastructure component registry.

---

## Completed Baseline (`v1.2.0`, Live)

All foundational architecture cycles and the multi-provider 10/10 installable catalog are **completed, verified, and live** on GitHub Pages at [blandskron.github.io/KronRegistry](https://blandskron.github.io/KronRegistry/).

| Milestone | Delivered Capabilities |
|---|---|
| **Catalog, Schemas & Projections** | 10 JSON Schema Draft 2020-12 contracts (`schemas/v1/`), controlled taxonomy (`v1.1.0`: `10` categories, `29` capabilities), `10` verified manifests across `5` namespaces (`6` official `cl.blandskron/*` + `4` community third-party: `org.keycloak/keycloak`, `tech.qdrant/qdrant`, `io.valkey/valkey`, `com.ollama/ollama`), deterministic static projections (`registry/v1/*`, `.well-known/kronregistry.json`, `llms.txt`), zero-dependency Node.js 24 engine. |
| **Static Discovery & Resolution** | Multi-facet static search (`search-index.json`, `npm run search`), SemVer range engine, topological dependency/compatibility resolver (`compatibility.json`, `npm run resolve`), and GitHub Pages publishing with static HTTP smoke verification (`npm run smoke`). |
| **Multi-Provider Blueprints & Agent Surfaces** | `4` verified capability-slot application blueprints (`authenticated-rag-service`, `dual-surface-capability-service`, `local-ai-rag-stack`, `authenticated-web-application`), zero-dependency read-only `stdio` MCP server (`@blandskron/kronregistry` `kronregistry-mcp`, local & remote HTTPS mirror), official-schema-validated `server.json`, and 3 OWASP-checked portable Agent Skills (`skills/*/SKILL.md`). |
| **Governance & Federation** | Multi-registry static federation (`federation.schema.json`, `npm run federate`) with priority collision handling, `allowedNamespaces` fencing, subpath-safe SSRF isolation, fault quarantine, namespace ownership rules, OSI SPDX allowlist, digest checks (`npm run verify:submission`), and weekly freshness audits. |
| **Portal, Read-Only API & Release Monitor** | Accessible zero-CDN static Web Catalog Explorer (`index.html`, `portal/`), optional stateless read-only OpenAPI 3.1.0 HTTP API (`api/v1/openapi.json`, `npm run api`) with `ETag`/`304` and strict CSP, and weekly advisory upstream release monitor (`npm run upstream`, `autoMergeAllowed: false`, scoped optional `GITHUB_TOKEN`). |
| **Full 10/10 Installable Expansion (`v1.1.0` – `v1.2.0`)** | Expanded taxonomy to `v1.4.0` (`38` capabilities), synced `cl.blandskron/kronrag` to `0.3.0`, onboarded 12 verified CNCF/Linux Foundation/OSS components achieving `10/10` installable category coverage and full slot substitutability, added 4 blueprints (`8` total), shipped zero-dependency ESM SDK (`src/index.mjs`) + TypeScript types (`types/index.d.ts`) + unified CLI (`kronregistry`, `kronregistry-mcp`, `kronregistry-api`) + `examples/federation.example.json`, and automated idempotent multi-channel publishing (`GHCR`, `npm` OIDC/`NPM_TOKEN` with provenance, `MCP Registry`, `GitHub Releases`, optional `Docker Hub`). |

**`v1.2.0` Production Baseline (`2026-12-28`):** `22` components across `17` namespaces (`20` installable covering all `10/10` categories, `2` in-development), `8` verified multi-provider blueprints, `38` active capabilities, `3` Agent Skills, `64/64` automated tests, `54/54` static HTTP smoke endpoints, `30/30` fresh entries (`0` broken URLs), `$0/month` static hosting cost.

---

## Ongoing Maintenance & Future Evolution

Future work prioritizes real catalog utility while keeping static JSON endpoints (`/.well-known/kronregistry.json`, `llms.txt`, `registry/v1/*`, `catalog/v1/*`) 100% functional as a zero-server fallback.

### Track A — Catalog Maintenance & Expansion

- Promote `cl.blandskron/kronllm` and `cl.blandskron/kronmcp` from `in-development` to installable entries once their upstream repositories publish real tagged releases and packages (surfaced automatically by `.github/workflows/upstream-monitor.yml`, always human-reviewed).
- Maintain verification freshness across all manifests and blueprints within the 90-day target window via `.github/workflows/freshness-audit.yml`.
- Continue onboarding external open-source component manifests (`io.github.<owner>/*` and domain reverse-DNS namespaces), federated third-party static registries, and new blueprints per [docs/GOVERNANCE.md](docs/GOVERNANCE.md).

### Track B — Upstream Package & MCP Registry Distribution

- Multi-channel automated release pipeline (`.github/workflows/publish-mcp.yml`) publishes automatically on every `v*` tag to **GHCR**, **Official MCP Registry (OIDC)**, **GitHub Releases**, optional **Docker Hub** (`DOCKERHUB_TOKEN`), and **npm** (`@blandskron/kronregistry` with `--provenance` via `NPM_TOKEN` or npm Trusted Publishing OIDC once configured on npmjs.com). Note: KronRegistry is a zero-dependency Node.js >= 24 project with no Python/PyPI artifact.

### Track C — Adoption-Gated Infrastructure Scaling (Deferred)

Managed databases, server-side search indexes, write APIs, or live DNS TXT attestation remain explicitly deferred ([ADR-0010](docs/adr/ADR-0010-cycle-7-adoption-gate-static-portal-and-readonly-api.md)) until **at least one** measurable adoption threshold is crossed and approved by a new ADR:

- Registered catalog exceeds **`250` components** across **`>= 15` external namespaces**, OR
- Uncompressed `registry/v1/search-index.json` exceeds **`2 MB`**, OR
- Sustained external community submissions exceed **`10` pull requests per week**.

---

## Governance Invariants

1. **Zero-server static fallback:** Static JSON endpoints and the static Web Catalog Explorer must always remain 100% functional with zero required backend or database.
2. **Evidence over fabrication:** No invented versions, capabilities, dependencies, or external security audits; every upstream release update is human-reviewed.
3. **Provider & ecosystem neutrality:** Zero mandatory coupling to Kron products, KronForge, or any cloud vendor; third-party namespaces work identically to first-party entries.
4. **Schema stability:** Breaking contract revisions require a new major directory (`schemas/v2/`) and an ADR under [`docs/adr/`](docs/adr/README.md).

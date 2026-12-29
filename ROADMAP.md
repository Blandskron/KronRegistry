# KronRegistry Roadmap

Single unified roadmap for **KronRegistry** — an open-source, provider-neutral, Agent-First infrastructure component registry.

---

## Completed Stage 1 Baseline (`v1.2.0`, Live & Closed)

All foundational architecture cycles (Cycles 1–7), 10/10 installable category coverage, zero-dependency ESM SDK + TypeScript types + unified CLI, and automated OIDC multi-channel publishing are **completed, verified, and live**.

| Channel / Surface | Live Status (`v1.2.0`) |
|---|---|
| **GitHub Pages (Static Registry & Web Explorer)** | Live at [blandskron.github.io/KronRegistry](https://blandskron.github.io/KronRegistry/) (`/.well-known/kronregistry.json`, `llms.txt`, `registry/v1/*`, `catalog/v1/*`, `api/v1/openapi.json`) |
| **npm Package (OIDC Trusted Publishing + Sigstore Provenance)** | Live at [`@blandskron/kronregistry`](https://www.npmjs.com/package/@blandskron/kronregistry) (`kronregistry`, `kronregistry-mcp`, `kronregistry-api`, ESM SDK + `types/index.d.ts`) |
| **GHCR Multi-Arch Container (`linux/amd64`, `linux/arm64`)** | Live at `ghcr.io/blandskron/kronregistry:1.2.0` (`:latest`) |
| **Official MCP Registry (OIDC + Cosign)** | Live as `io.github.Blandskron/kronregistry` (`1.0.0`, `1.1.0`, `1.2.0`) |
| **GitHub Releases & CI Matrix** | Automated release creation on `v*` tags; `64/64` tests (`19` suites), `54/54` static smoke endpoints, `30/30` fresh entries (`0` broken URLs) across Ubuntu, Windows, and macOS |

**`v1.2.0` Stage 1 Closure Baseline (`2026-12-29`):** `22` verified components across `17` namespaces (`20` installable covering all `10/10` taxonomy categories, `2` honestly marked `in-development`), `8` multi-provider capability-slot blueprints, `38` active capabilities (`taxonomyVersion: 1.4.0`), `3` Agent Skills, runnable `examples/federation.example.json`, `15` single-purpose canonical Markdown documents, and `$0/month` static hosting cost.

---

## Ongoing Maintenance & Future Evolution

Future work prioritizes real catalog utility while keeping static JSON endpoints (`/.well-known/kronregistry.json`, `llms.txt`, `registry/v1/*`, `catalog/v1/*`) 100% functional as a zero-server fallback.

### Track A — Catalog Maintenance & Expansion

- Promote `cl.blandskron/kronllm` and `cl.blandskron/kronmcp` from `in-development` to installable entries once their upstream repositories publish real tagged releases and packages (surfaced automatically by `.github/workflows/upstream-monitor.yml`, always human-reviewed).
- Maintain verification freshness across all manifests and blueprints within the 90-day target window via `.github/workflows/freshness-audit.yml` and review weekly upstream drift via `.github/workflows/upstream-monitor.yml`.
- Continue onboarding verified OSI-licensed external components (`io.github.<owner>/*` and domain reverse-DNS namespaces), federated third-party static registries, and new multi-provider blueprints per [docs/GOVERNANCE.md](docs/GOVERNANCE.md).

### Track B — Optional Distribution Enhancements

- **Completed:** Automated OIDC publishing to GitHub Pages, GHCR, npm (with Sigstore provenance), Official MCP Registry, and GitHub Releases via `.github/workflows/publish-mcp.yml`.
- **Optional:** Add `DOCKERHUB_TOKEN` repository secret if Docker Hub mirroring (`blandskron/kronregistry`) is desired alongside GHCR, and optionally advertise the `npm` package entry alongside `oci` in `server.json` on the next minor release.

### Track C — Adoption-Gated Infrastructure Scaling (Deferred)

Managed databases, server-side search indexes, write APIs, or live DNS TXT attestation remain explicitly deferred ([ADR-0010](docs/DECISIONS.md#adr-0010)) until **at least one** measurable adoption threshold is crossed and approved by a new ADR in [docs/DECISIONS.md](docs/DECISIONS.md):

- Registered catalog exceeds **`250` components** across **`>= 15` external namespaces**, OR
- Uncompressed `registry/v1/search-index.json` exceeds **`2 MB`** (currently `93.9 kB`), OR
- Sustained external community submissions exceed **`10` pull requests per week**.

---

## Governance Invariants

1. **Zero-server static fallback:** Static JSON endpoints and the static Web Catalog Explorer must always remain 100% functional with zero required backend or database.
2. **Evidence over fabrication:** No invented versions, capabilities, dependencies, or external security audits; every upstream release update is human-reviewed.
3. **Provider & ecosystem neutrality:** Zero mandatory coupling to Kron products, KronForge, or any cloud vendor; third-party namespaces work identically to first-party entries.
4. **Schema stability:** Breaking contract revisions require a new major directory (`schemas/v2/`) and an ADR entry in [`docs/DECISIONS.md`](docs/DECISIONS.md).

# Cycle 7 Adoption Gate Assessment

**Assessment Date:** `2026-12-27`  
**Decision:** Approved by maintainer with **zero-always-on-cost, static-first execution constraints** ([ADR-0010](adr/ADR-0010-cycle-7-adoption-gate-static-portal-and-readonly-api.md)).

---

## 1. Measured Baseline Metrics (Honest Pre-Cycle 7 State)

| Metric | Observed Value (`2026-12-27`) | Implication |
|---|---|---|
| Registered components | `6` official (`cl.blandskron/*`), `0` external PRs yet | Full catalog payload is `< 100 KB`; no database or search cluster is warranted. |
| Registered blueprints | `2` verified capability-slot blueprints | Evaluatable instantaneously in-memory (< 10 ms). |
| Static HTTP endpoints | `28` verified static JSON/schema/discovery files | Static CDN / GitHub Pages serves 100% of read traffic at `$0` hosting cost. |
| External third-party traffic | Not yet measured (newly published repository) | Provisioning managed databases or paid cloud APIs would create unjustified recurring cost. |

---

## 2. Architectural Scoping Decision for Cycle 7

Because maintainer authorization was granted to complete Cycle 7 deliverables now while external adoption is still emerging, Cycle 7 is deliberately scoped to **zero-infrastructure-cost, backward-compatible capabilities**:

1. **Static-First Accessible Web Portal (`index.html`, `portal/`):**
   - Pure semantic HTML5, CSS custom properties (light/dark, responsive, reduced-motion, WCAG keyboard focus), and vanilla ESM JavaScript consuming `registry/v1/*` and `catalog/v1/*` directly over relative HTTP paths.
   - Deployed directly on GitHub Pages alongside static JSON endpoints at **$0/month**.
   - Zero `innerHTML` usage with manifest data (DOM node construction via `textContent` only) and zero external third-party CDN/font/script requests.
2. **Stateless Read-Only HTTP API + OpenAPI 3.1.0 (`api/v1/openapi.json`, `src/api/http-server.mjs`, `scripts/api-server.mjs`):**
   - Zero-dependency Node.js 24 HTTP server exposing read-only REST endpoints (`/api/v1/components`, `/api/v1/resolve`, `/api/v1/blueprints`, `/api/v1/capabilities`, `/api/v1/compatibility`, `/api/v1/health`, `/api/v1/openapi.json`) directly from static catalog projections, with `ETag` / `304 Not Modified`, `Cache-Control`, CORS, RFC 9457 Problem Details errors, and security headers.
   - Completely optional to host: static JSON endpoints (`/.well-known/kronregistry.json`, `registry/v1/*`, `catalog/v1/*`) remain the 100% functional zero-server fallback.
3. **Human-Reviewed Upstream Release Monitor (`src/application/release-monitor.mjs`, `scripts/check-upstream.mjs`, `.github/workflows/upstream-monitor.yml`):**
   - Weekly read-only GitHub Actions audit checking upstream OCI/Docker Hub, PyPI, npm, and GitHub Releases for newer versions and publishing a review summary for maintainers (`autoMergeAllowed: false`).

---

## 3. Future Scaling Triggers (Deferred Beyond v0.7.0)

Managed databases, server-side full-text/vector search, or write APIs remain deferred until measurable adoption triggers occur:

- Catalog exceeds `250` registered components across `>= 15` external namespaces, OR
- Static `search-index.json` exceeds `2 MB` uncompressed, OR
- Automated third-party submissions exceed `10` pull requests per week.

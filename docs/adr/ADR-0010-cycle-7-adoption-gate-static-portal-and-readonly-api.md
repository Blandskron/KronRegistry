# ADR-0010: Cycle 7 Adoption Gate, Static-First Web Portal, Stateless Read-Only API, and Upstream Release Monitor

- **Status:** Accepted
- **Date:** 2026-12-27
- **Owners:** KronRegistry Maintainers

## Context

Cycle 7 in [`ROADMAP.md`](../../ROADMAP.md) covers an accessible web catalog explorer, a read-only HTTP API with an OpenAPI 3.1.0 specification, and an upstream release monitor. At assessment time (`2026-12-27`), measured adoption is early (`6` official components, `2` blueprints, `< 100 KB` total catalog payload). Committing to a managed database or paid cloud hosting would introduce recurring cost and operational complexity ahead of demand (deferred until the adoption thresholds in [`ROADMAP.md`](../../ROADMAP.md#track-c--adoption-gated-infrastructure-scaling-deferred) are crossed).

## Decision

Implement Cycle 7 (`v0.7.0`) under a **zero-always-on-cost, static-first architecture**:

1. **Accessible Static Web Portal (`index.html`, `portal/styles.css`, `portal/app.js`):**
   - Pure HTML5, CSS, and vanilla ESM with zero external dependencies, zero build step, zero third-party CDNs, and zero `innerHTML` usage with manifest content.
   - Consumes `registry/v1/*` and `catalog/v1/*` over relative URLs so GitHub Pages serves both the machine registry and the human web explorer from a single static origin.
2. **Stateless Read-Only HTTP API (`api/v1/openapi.json`, `src/api/http-server.mjs`, `scripts/api-server.mjs`):**
   - Zero-dependency Node.js 24 HTTP server backed directly by static projections and Cycle 2–4 query/resolver/blueprint engines.
   - Implements OpenAPI 3.1.0, `ETag` + `If-None-Match` (`304 Not Modified`), `Cache-Control`, CORS, RFC 9457 `application/problem+json` errors, strict security headers, and `405` rejection for write methods.
   - Preserves 100% static JSON fallback parity (`/.well-known/kronregistry.json`, `llms.txt`, `registry/v1/*`, `catalog/v1/*`).
3. **Human-Reviewed Upstream Release Monitor (`src/application/release-monitor.mjs`, `.github/workflows/upstream-monitor.yml`):**
   - Probes upstream Docker Hub/OCI, PyPI, npm, and GitHub Releases on a weekly schedule or manual dispatch and reports newer SemVer releases for **human review only** (never auto-merging or blindly mutating manifests).

## Alternatives Considered

- **Single-Page App with React/Vite/Tailwind + PostgreSQL + FastAPI backend:** Introduces build pipelines, dependency trees, and recurring server/database hosting costs without adoption justification. Rejected.
- **Auto-committing / auto-merging upstream release updates:** Violates the evidence-over-fabrication rule because a new upstream release may change capabilities, requirements, or security posture. Rejected in favor of advisory review reports.

## Consequences

### Positive

- Zero recurring infrastructure cost on GitHub Pages while delivering a complete web explorer, OpenAPI 3.1.0 read-only API, and automated upstream release tracking.
- Preserves the zero-dependency Node.js 24 quality gate ([ADR-0003](ADR-0003-zero-dependency-node-quality-gate.md)) and 100% static fallback compatibility.

### Negative / Trade-offs

- Running the dynamic `/api/v1/*` HTTP endpoints in production requires hosting the stateless Node.js 24 process (e.g., on any container host), whereas the web portal and static JSON registry run directly on GitHub Pages with zero backend.

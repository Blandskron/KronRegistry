# Operations Runbook, Hosting Cost Envelope & Security Boundaries

This runbook covers operating **KronRegistry's** static Web Catalog Explorer, optional stateless read-only HTTP API, and scheduled audit workflows.

---

## 1. Hosting Cost Envelope

| Deployment Mode | Infrastructure Required | Recurring Cost | Capabilities Served |
|---|---|---|---|
| **Static GitHub Pages (Default)** | GitHub Pages (`.github/workflows/pages.yml`) | **$0 / month** | Web Catalog Explorer (`index.html`, `portal/`), OpenAPI 3.1.0 spec (`api/v1/openapi.json`), `/.well-known/kronregistry.json`, `llms.txt`, `schemas/v1/*`, `registry/v1/*`, `catalog/v1/*` |
| **Stateless Read-Only HTTP API (Optional)** | Any Node.js >= 24 container/process (`npm run api`) | Minimal single-container compute (0 database cost) | All static assets **plus** dynamic query `/api/v1/components`, `/api/v1/resolve`, `/api/v1/blueprints/{ns}/{name}?evaluate=true`, `/api/v1/health`, `ETag`/`304` |
| **Local / Air-Gapped Agent Mode** | Node.js >= 24 (`npm run mcp` or `npm run search/resolve/blueprint`) | **$0** | Full offline discovery, search, resolution, blueprints, and MCP `stdio` tools |

---

## 2. Running the Stateless Read-Only HTTP API

```bash
# Default loopback binding (127.0.0.1:8787)
npm run api

# Custom host/port (e.g., behind a TLS reverse proxy)
npm run api -- --host 0.0.0.0 --port 8080
```

### Health & Caching Contract

- **Liveness probe:** `GET /api/v1/health` returns `200 OK` (`Cache-Control: no-store`) with loaded component and blueprint counts.
- **HTTP caching:** All data endpoints return strong SHA-256 `ETag` headers and `Cache-Control: public, max-age=300`, honoring `If-None-Match` with `304 Not Modified`.
- **Error format:** Errors return RFC 9457 `application/problem+json` (`type`, `title`, `status`, `detail`, `code`).
- **Write protection:** Any `POST`, `PUT`, `PATCH`, or `DELETE` request returns `405 Method Not Allowed`.

---

## 3. Security Posture & Headers

- **Strict CSP:** `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'`.
- **Additional headers:** `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`.
- **Portal XSS defense:** `portal/app.js` uses zero `innerHTML` / `outerHTML` / `eval` calls; all manifest fields are rendered via `textContent`.
- **Zero third-party CDNs:** The Web Catalog Explorer loads no external scripts, fonts, or stylesheets.

---

## 4. Scheduled Maintenance & Triage Workflows

| Workflow | Schedule | Action Policy |
|---|---|---|
| [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) | Every push & PR | Blocks merge if schemas, semantics, skills, tests, HTTP smoke, or projection parity fail |
| [`.github/workflows/pages.yml`](../.github/workflows/pages.yml) | Push to `main` (static paths) | Runs `npm run quality` before staging public-only `_site` artifact |
| [`.github/workflows/freshness-audit.yml`](../.github/workflows/freshness-audit.yml) | Mondays `06:00 UTC` | Audits 90/180-day verification age; optional `--check-urls` on manual dispatch |
| [`.github/workflows/upstream-monitor.yml`](../.github/workflows/upstream-monitor.yml) | Mondays `07:00 UTC` | Checks upstream OCI/PyPI/npm/GitHub Releases and publishes a **read-only advisory summary** (`autoMergeAllowed: false`) |

### Upstream Release Triage Procedure

1. Review `update-available` or `first-release-detected` entries reported by `npm run upstream -- --markdown`.
2. Inspect the upstream repository's `CHANGELOG.md`, `SECURITY.md`, release notes, and runtime requirements directly.
3. Update the component's canonical `manifest.json` (`versioning`, `distribution`, `capabilities`, `verifiedAt`, `evidence`), run `npm run build && npm run quality`, and open a pull request for review.

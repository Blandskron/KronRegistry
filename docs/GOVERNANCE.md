# Governance, Federation, and Operations Guide

This guide defines **KronRegistry's** trust tiers, namespace ownership and license rules, multi-registry static federation, and operational/security posture.

---

## 1. Trust Tiers & Namespace Ownership

### Trust Tiers (`governance.validation.level`)

| Tier | Scope | Admission & Verification Requirements |
|---|---|---|
| `official` | Reserved maintainer namespaces (e.g., `cl.blandskron`) | Verified directly against official repositories and upstream registries by core maintainers. |
| `community` | Open-source submissions via PR under `io.github.<owner>` or domain reverse-DNS | Must pass `npm run verify:submission`, `npm run quality`, namespace ownership checks, OSI SPDX allowlist, and maintainer review. |
| `third-party` | Components hosted in federated static catalogs or external submissions | Must conform to `component.schema.json`, `allowedNamespaces` fencing, OSI SPDX allowlist, and honest security disclosure (`externalAudit`, `knownLimitations`). |

> **Important:** `validation.status: "verified"` confirms manifest metadata accuracy on `verifiedAt`; it is **never** an independent security audit (`governance.security.externalAudit`).

### Automated Ownership, License & Provenance Rules

Enforced in `src/domain/verification-rules.mjs` (`npm run validate -- --strict` and `npm run verify:submission`):

1. **Reserved official namespaces (`cl.blandskron`):** Restricted to `validation.level: "official"` with repositories under `https://github.com/Blandskron/`.
2. **GitHub namespaces (`io.github.<owner>`):** `vendor.repository` must match `https://github.com/<owner>/...` (case-insensitive owner match).
3. **Domain reverse-DNS namespaces (e.g., `org.example`):** `vendor.url` or a cited `governance.validation.evidence[]` URL must match the reversed domain (`example.org` or `*.example.org`).
4. **OSI SPDX allowlist:** Every `governance.license` expression (including `OR`, `AND`, and `WITH` compounds) must contain only approved OSI open-source identifiers (`0BSD`, `AGPL-3.0-only`, `AGPL-3.0-or-later`, `Apache-2.0`, `BSD-2-Clause`, `BSD-3-Clause`, `CC0-1.0`, `EUPL-1.2`, `GPL-2.0-only`, `GPL-2.0-or-later`, `GPL-3.0-only`, `GPL-3.0-or-later`, `ISC`, `LGPL-2.1-only`, `LGPL-3.0-only`, `LGPL-3.0-or-later`, `MIT`, `MPL-2.0`, `PostgreSQL`, `Unlicense`, `Zlib`).
5. **Cryptographic digests:** Any declared `digest` must provide an exact 64-hex `sha256:` or 128-hex `sha512:` value.
6. **Objective Trust Ladder (`L0–L3`):** Evaluated by `classifyTrustLevel()` in `src/domain/security-linter.mjs` (`L0 Declared` -> `L1 Verified Metadata` -> `L2 Cryptographically Pinned` -> `L3 Audited & Provenance-Attested`). Optional `governance.validation.ownershipProof` (`github-oidc | dns-txt | well-known | static-host`) records verifiable ownership targets.
7. **Static OWASP & Agent Security Linting:** Rejects Trojan Source invisible/bidi Unicode characters, indirect prompt-injection directives, unsafe `installCommand` patterns (`curl|sh`, `irm|iex`, `base64 -d|sh`, `eval`, cleartext `http://`, `:latest` on `stable` components), and warns on cross-namespace typosquatting.

---

## 2. Freshness, Deprecation, and Yanking Lifecycle

- **Freshness thresholds:** `0–90` days passes, `91–180` days warns, `> 180` days or future dates fail CI.
- **Yanking a version:** Set `"yanked": true` in `versioning.versions[]`; the resolver skips yanked versions and validation forbids `latestStable` from pointing to them.
- **Deprecating/archiving a component:** Transition `lifecycle` to `"deprecated"` or `"archived"` and retain historical manifest paths so existing URLs do not silently 404.

---

## 3. Multi-Registry Static Federation

**Schema:** [`schemas/v1/federation.schema.json`](../schemas/v1/federation.schema.json) · **Example:** [`examples/federation.example.json`](../examples/federation.example.json) · **Decision:** [ADR-0009](DECISIONS.md#adr-0009) · **CLI:** `npm run federate -- examples/federation.example.json --json`

Any static origin (GitHub Pages, Cloudflare Pages, S3/R2, or internal HTTP server) becomes a compatible federated source by publishing `/.well-known/kronregistry.json`, `/registry/v1/index.json`, and `/catalog/v1/components/<ns>/<name>/manifest.json` conforming to `schemas/v1/`.

```json
{
  "$schema": "https://blandskron.github.io/KronRegistry/schemas/v1/federation.schema.json",
  "schemaVersion": "1.0.0",
  "federationId": "org.example/platform-federation",
  "registries": [
    {
      "id": "cl.blandskron/kronregistry",
      "name": "KronRegistry Official",
      "trustTier": "official",
      "priority": 1,
      "discoveryUrl": "https://blandskron.github.io/KronRegistry/.well-known/kronregistry.json",
      "allowedNamespaces": ["cl.blandskron"]
    },
    {
      "id": "org.example/partner-registry",
      "name": "Example Foundation Registry",
      "trustTier": "third-party",
      "priority": 50,
      "discoveryUrl": "https://registry.example.org/.well-known/kronregistry.json",
      "allowedNamespaces": ["org.example"]
    }
  ]
}
```

### Federation Security & Isolation Guarantees

1. **Priority ordering:** Ascending `priority` (`1` wins over `50`); lower-priority duplicates are rejected with `NAMESPACE_COLLISION`.
2. **Namespace fencing (`allowedNamespaces`):** Manifests outside a source's permitted namespaces are quarantined with `NAMESPACE_VIOLATION`.
3. **Full remote validation:** Every remote manifest passes JSON Schema, namespace ownership, SPDX allowlist, and digest checks before admission.
4. **Fault quarantine:** Offline or malformed registries are isolated (`status: "quarantined"`, `REGISTRY_LOAD_FAILED`) without affecting healthy sources.
5. **Subpath-safe SSRF guard:** Only `https://` (or loopback `127.0.0.1` in tests) is permitted, and all index/manifest fetches are fenced strictly inside the site prefix derived before `/.well-known/` (supporting both root origins and project subpaths like `/KronRegistry/`).
6. **TUF-Lite Integrity, Revocations & Air-Gapped Mirroring ([ADR-0013](DECISIONS.md#adr-0013)):** Registries publish deterministic `registry/v1/snapshot.json` (SHA-256 hashes of all targets, optionally signed with Ed25519) and `registry/v1/revocations.json`. Federated clients enforce timeouts, response byte caps, bounded concurrency, `ETag`/`304` caching, `summary.id === manifest.id` parity, snapshot/signature verification, revocation quarantine (`COMPONENT_REVOKED`), and air-gapped bundling via `kronregistry mirror`.

All third-party submission, anti-hijacking, and multi-registry federation scenarios are verified continuously by automated suites in [`tests/verification-rules.test.mjs`](../tests/verification-rules.test.mjs), [`tests/federation.test.mjs`](../tests/federation.test.mjs), and [`tests/registry-builder.test.mjs`](../tests/registry-builder.test.mjs).

---

## 4. Operations, Hosting Cost & Security Posture

### Hosting Modes & Cost Envelope

| Deployment Mode | Infrastructure | Cost | Surface Served |
|---|---|---|---|
| **Static GitHub Pages (Default)** | GitHub Pages ([`.github/workflows/pages.yml`](../.github/workflows/pages.yml)) | **$0 / month** | Web Catalog Explorer (`index.html`, `portal/`), OpenAPI 3.1.0 spec, `/.well-known/kronregistry.json`, `llms.txt`, `schemas/v1/*`, `registry/v1/*`, `catalog/v1/*` |
| **Optional Stateless Read-Only HTTP API** | Node.js >= 24 (`npm run api [-- --host 0.0.0.0 --port 8080]`) | Minimal single-process compute (0 database) | All static assets plus dynamic `/api/v1/{health,components,resolve,blueprints,capabilities,categories,compatibility,discovery,openapi.json}` |
| **Local / Air-Gapped SDK, CLI & Agent Mode** | Node.js >= 24 (`npx @blandskron/kronregistry`, ESM SDK, `npm run mcp`) or GHCR OCI (`ghcr.io/blandskron/kronregistry:1.3.0`) | **$0** | Offline discovery, resolution, blueprints, typed SDK imports, and MCP `stdio` tools |

### HTTP API Caching & Security Headers

- **Liveness:** `GET /api/v1/health` (`200 OK`, `Cache-Control: no-store`).
- **Caching:** Strong SHA-256 `ETag`, `Cache-Control: public, max-age=300`, `If-None-Match` -> `304 Not Modified`.
- **Errors & write blocking:** RFC 9457 `application/problem+json`; `POST`/`PUT`/`PATCH`/`DELETE` return `405 Method Not Allowed`.
- **Headers & XSS hygiene:** Strict `Content-Security-Policy` (`default-src 'self'; object-src 'none'; frame-ancestors 'none'`), `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`, zero external CDNs, and zero `innerHTML` in `portal/app.js`.

### Automated Workflows & Release Triage

| Workflow | Trigger | Policy |
|---|---|---|
| [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) | Every push & PR | Blocks merge if schemas, semantics, skills, tests, smoke, or deterministic parity fail across Linux, Windows, and macOS |
| [`.github/workflows/pages.yml`](../.github/workflows/pages.yml) | Push to `main` (static paths) | Runs `npm run quality`, stages public-only `_site`, and deploys to GitHub Pages with `include-hidden-files: true` |
| [`.github/workflows/publish-mcp.yml`](../.github/workflows/publish-mcp.yml) | Tag `v*` + manual | Runs `npm run quality`, verifies version parity, pushes multi-arch OCI to GHCR (plus optional Docker Hub), publishes `@blandskron/kronregistry` to npm via **OIDC Trusted Publishing with Sigstore provenance** (zero static `NPM_TOKEN` needed), publishes `io.github.Blandskron/kronregistry` via OIDC + Cosign to the Official MCP Registry (idempotently), and creates the GitHub Release ([ADR-0011](DECISIONS.md#adr-0011)) |
| [`.github/workflows/freshness-audit.yml`](../.github/workflows/freshness-audit.yml) | Mondays `06:00 UTC` + manual | Audits 90/180-day verification age (with optional `check_urls=true`) |
| [`.github/workflows/upstream-monitor.yml`](../.github/workflows/upstream-monitor.yml) | Mondays `07:00 UTC` + manual | Read-only advisory upstream release drift check (`autoMergeAllowed: false`, optional `GITHUB_TOKEN` scoped strictly to `api.github.com`); maintainers verify upstream changelogs and security notes before opening a PR |
| [`.github/workflows/osv-audit.yml`](../.github/workflows/osv-audit.yml) | Mondays `08:00 UTC` + manual | Read-only advisory OSV.dev PURL vulnerability scan (`autoMergeAllowed: false`, `permissions: contents: read`) |

# ADR-0005: Static Search Index and GitHub Pages Publishing Surface

- **Status:** Accepted
- **Date:** 2026-12-27
- **Owners:** KronRegistry Maintainers

## Context

Cycle 2 requires multi-facet component discovery (filtering by capabilities, category, lifecycle, license, protocol, runtime, distribution type, platform, and installability) and automated publishing to GitHub Pages without introducing a search backend or violating the zero-dependency architecture.

## Decision

1. Generate a deterministic static search projection at `registry/v1/search-index.json` conforming to `schemas/v1/search-index.schema.json`, containing normalized search tokens, precomputed facet counts, and abbreviated component documents.
2. Provide a pure, zero-dependency query engine (`src/application/query-engine.mjs`) and CLI (`scripts/search.mjs` / `npm run search`) operating directly on `registry/v1/search-index.json` with deterministic scoring and tie-breaking (`score` -> `installable` -> lifecycle maturity -> `id`).
3. Stage and publish **only** the public static surface (`.nojekyll`, `llms.txt`, `.well-known/`, `schemas/`, `catalog/`, `registry/`) via `.github/workflows/pages.yml`, gated behind `npm run quality` (strict validation, unit/integration tests, and loopback HTTP smoke tests via `scripts/smoke-site.mjs`).

## Alternatives Considered

- **Hosted search service (Algolia / Meilisearch / Typesense):** Rejected because it adds external credentials, runtime cost, and breaks offline/air-gapped agent usage at current catalog scale.
- **Publishing the entire repository root to GitHub Pages:** Rejected in favor of staging only public static directories into `_site` so internal scripts, tests, and `package.json` are never exposed on the public static origin.

## Consequences

### Positive

- Instant offline and static-HTTP multi-facet search with zero backend infrastructure.
- Strict public/private boundary enforced both by the Pages staging workflow and by the local HTTP smoke test (`GET /package.json` must return `404`).
- Stable URL contract verified automatically before every deployment.

### Negative / Trade-offs

- Full-text search uses deterministic lexical tokenization rather than semantic/vector retrieval; acceptable until catalog scale warrants dynamic search in Cycle 7.

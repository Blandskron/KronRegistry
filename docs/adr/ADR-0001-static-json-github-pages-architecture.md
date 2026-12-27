# ADR-0001: Static JSON, JSON Schema, and GitHub Pages Architecture

- **Status:** Accepted
- **Date:** 2026-12-27
- **Owners:** KronRegistry Maintainers

## Context

KronRegistry needs to serve structured, machine-readable metadata about infrastructure components to developers and AI coding agents. Introducing a relational database, REST API server, and hosting infrastructure in Cycle 1 would create operational cost, security surface, and maintenance overhead before real adoption exists.

## Decision

Adopt a pure static architecture built on:

1. Canonical JSON files under `catalog/v1/` validated by JSON Schema Draft 2020-12 (`schemas/v1/`).
2. Deterministically generated read-only projections under `registry/v1/` (`index.json`, `capabilities.json`, `categories.json`), `.well-known/kronregistry.json`, and `llms.txt`.
3. Static distribution compatible with GitHub Pages (`.nojekyll`) and any HTTP static host or CDN.

Dynamic APIs and web services are explicitly deferred to Cycle 7 and gated on measured adoption.

## Alternatives Considered

- **Custom REST API + PostgreSQL in Cycle 1:** Rejected due to premature operational complexity, hosting cost, and unnecessary failure modes for a read-mostly catalog.
- **Single monolithic `catalog.json` edited by hand:** Rejected because multi-contributor pull requests collide on one file and full-catalog fetches waste AI agent token budgets.

## Consequences

### Positive

- Zero infrastructure cost, high availability via CDN/GitHub Pages, full Git audit trail, and trivial offline/air-gapped mirroring.
- Two-tier static projections keep agent discovery fast and token-efficient.

### Negative / Trade-offs

- Write operations occur via Git pull requests rather than live HTTP POST endpoints.
- Generated projections must stay synchronized with canonical manifests (enforced by CI parity checks).

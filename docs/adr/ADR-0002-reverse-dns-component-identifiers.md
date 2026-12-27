# ADR-0002: Reverse-DNS Component Identifiers and Per-Component Manifest Layout

- **Status:** Accepted
- **Date:** 2026-12-27
- **Owners:** KronRegistry Maintainers

## Context

KronRegistry starts with six BLANDSKRON components but must support arbitrary third-party open-source components and federated registries in Cycle 6 without naming collisions or centralized trademark arbitration.

## Decision

Identify every component as `<reverse-dns-namespace>/<component-slug>` (e.g., `cl.blandskron/kroniam`, `org.example/open-cache`) and map its canonical file directly to:

```text
catalog/v1/components/<namespace>/<name>/manifest.json
```

## Alternatives Considered

- **Flat unscoped names (`kroniam`, `agnara`):** Rejected because flat namespaces suffer from squatting, collisions across organizations, and poor federation compatibility.
- **GitHub-only namespaces (`github/Blandskron/KronIAM`):** Rejected because it couples component identity to a single code-hosting provider rather than allowing domain-based identity (`cl.blandskron`, `org.postgresql`, `io.github.*`).

## Consequences

### Positive

- Globally unique, collision-free identifiers aligned with MCP Registry (`server.json`) and OCI annotation conventions.
- Clean migration path for DNS or OIDC namespace ownership verification in Cycle 6.
- Predictable static URL template (`catalog/v1/components/{namespace}/{name}/manifest.json`).

### Negative / Trade-offs

- Slightly longer component IDs than flat names; mitigated by providing `displayName` and `name` fields in both manifests and compact indexes.

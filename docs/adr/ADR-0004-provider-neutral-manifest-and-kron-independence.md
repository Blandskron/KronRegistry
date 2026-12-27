# ADR-0004: Provider-Neutral Manifest Contract and Independence from Kron and KronForge

- **Status:** Accepted
- **Date:** 2026-12-27
- **Owners:** KronRegistry Maintainers

## Context

KronRegistry is created by BLANDSKRON and initialized with six ecosystem projects, while `KronForge` serves as an engineering reference for Agents-First standards. Coupling KronRegistry's schemas, taxonomy, or validation rules to BLANDSKRON, Kron products, or KronForge would undermine open-source neutrality and prevent external organizations from adopting or hosting KronRegistry-compatible catalogs.

## Decision

1. Keep `schemas/v1/`, `catalog/v1/taxonomy.json`, `src/`, and `scripts/` completely free of mandatory references to BLANDSKRON, Kron products, or KronForge.
2. Require every manifest to explicitly declare `compatibility.standalone` and `compatibility.ecosystemIndependent`, and provide reverse-DNS `extensions` for optional ecosystem metadata.
3. Verify independence automatically in tests (`tests/registry-builder.test.mjs`) using a pure third-party fixture (`org.example/open-cache`) containing zero Kron entries.
4. Keep future KronForge integration (Cycle 4) strictly unidirectional and contract-based over static HTTP JSON endpoints.

## Alternatives Considered

- **Embedding KronRegistry inside KronForge:** Rejected because an infrastructure component registry and an AI engineering documentation/prompts framework have distinct lifecycles, audiences, and release cadences.
- **Hardcoding Kron component names into schema enums:** Rejected because it violates vendor neutrality and breaks third-party extensibility.

## Consequences

### Positive

- Any open-source project or organization can register components or fork/federate KronRegistry without adopting Kron or KronForge.
- Clear separation of concerns between KronForge (engineering knowledge, prompts, protocols) and KronRegistry (discoverable, installable software infrastructure components).

### Negative / Trade-offs

- Cross-project coordination with KronForge blueprints (Cycle 4) relies on versioned JSON contracts rather than shared internal modules.

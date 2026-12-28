# ADR-0007: Capability-Slot Blueprints and Bidirectional Independence with KronForge

- **Status:** Accepted
- **Date:** 2026-12-27
- **Owners:** KronRegistry Maintainers

## Context

Cycle 4 introduces reusable application blueprints composing multiple infrastructure components into repeatable reference architectures, alongside interoperability guidance for [KronForge](https://github.com/Blandskron/KronForge). If blueprints hardcoded specific component IDs without capability contracts, swapping a Kron component for a third-party alternative would break validation and violate provider neutrality. Similarly, coupling KronRegistry directly to KronForge packages would create circular ecosystem lock-in.

## Decision

1. **Capability-Slot Blueprint Model (`schemas/v1/blueprint.schema.json`):**
   - Every blueprint defines `slots[]` by **required functional capabilities** (`requiredCapabilities[]`, aligned with `catalog/v1/taxonomy.json`) and optional `acceptedComponentTypes[]`, rather than hardcoding vendor lock-in.
   - Each slot declares a verified, installable `defaultBinding` (`componentId` + SemVer `versionRange`), while the blueprint evaluator (`src/application/blueprint-resolver.mjs` + `scripts/blueprint.mjs --bind slot=componentId`) allows substituting any conforming first-party or third-party component and validates both slot capability satisfaction and full Cycle 3 dependency/platform resolution.
2. **Honesty Gate for Blueprints:**
   - Blueprints MUST NOT bind `in-development` (`installable: false`) components.
   - A `stable` blueprint MUST bind all `required: true` slots exclusively to `stable` components; pre-1.0 required bindings require the blueprint's own `maturity` to be `beta` or lower.
   - Wiring edges explicitly declare `verified: true | false` so unverified cross-component integrations are never overstated.
3. **Strict Bidirectional Independence with KronForge:**
   - KronRegistry exposes blueprints purely via static HTTP JSON (`registry/v1/blueprints.json`, `catalog/v1/blueprints/<ns>/<name>/blueprint.json`) and documents loose, read-only HTTP consumption in [docs/AGENT_GUIDE.md](../AGENT_GUIDE.md#5-external-orchestrator-interoperability-non-normative).
   - Zero `kronforge` imports, packages, or schema dependencies exist in KronRegistry (enforced automatically by `tests/blueprint-resolver.test.mjs`).

## Alternatives Considered

- **Static component-list recipes without capability slots:** Simpler schema, but prevents verifiable third-party substitution and couples blueprints to specific vendors. Rejected.
- **Embedding KronForge CLI or pack schemas inside KronRegistry:** Creates build-time/runtime coupling between two independent open-source repositories. Rejected.

## Consequences

### Positive

- Developers and AI agents can adopt proven reference architectures immediately using verified default bindings, or swap any slot for a third-party provider while preserving automated capability and compatibility verification.
- Both KronRegistry and KronForge evolve on independent release cycles over stable static JSON contracts.

### Negative / Trade-offs

- Slot substitution checks capability IDs and compatibility metadata statically; runtime wiring verification (e.g., testing a swapped third-party OIDC provider against live KronRAG) remains the responsibility of the consuming application's integration tests.

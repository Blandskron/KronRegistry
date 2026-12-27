# ADR-0006: Deterministic SemVer Range Engine, Topological Resolver, and Compatibility Matrix

- **Status:** Accepted
- **Date:** 2026-12-27
- **Owners:** KronRegistry Maintainers

## Context

Cycle 3 requires developers and AI agents to resolve transitive component dependencies, evaluate version constraints (including PEP 440-style partial bounds such as `>=1.0.4,<1.1` used by Python components alongside npm-style caret/tilde ranges), detect explicit incompatibilities, intersect container platforms, and inspect shared runtime services before generating code or deployment manifests.

## Decision

1. Implement a pure, zero-dependency SemVer range evaluator (`src/domain/semver-range.mjs`) supporting exact matches (`=`, `==`), inequality (`!=`), comparison bounds (`>=`, `<=`, `>`, `<`, including partial bounds like `<1.1` -> `<1.1.0`), caret (`^`), tilde (`~`), wildcards (`*`, `1.x`), comma/space AND conjunctions, and `||` OR disjunctions, with safe prerelease handling.
2. Implement a deterministic stack resolver (`src/application/resolver.mjs` + `scripts/resolve.mjs`) producing JSON plans conforming to `schemas/v1/resolution-plan.schema.json`:
   - Topological install order via Kahn's algorithm with lexicographical tie-breaking (dependencies always precede dependents).
   - Multi-constraint SemVer satisfaction preferring stable releases when available.
   - Explicit conflict diagnostics (`UNKNOWN_COMPONENT`, `INVALID_VERSION_RANGE`, `VERSION_CONFLICT`, `EXPLICIT_INCOMPATIBILITY`, `DEPENDENCY_CYCLE`, `PLATFORM_MISMATCH`, and `NOT_INSTALLABLE` in `--strict-installable` mode).
   - Non-container platforms (`os-independent`, `web-browser`) do not falsely fail container architecture (`linux/amd64`, `linux/arm64`) intersection.
3. Generate a static compatibility matrix projection (`registry/v1/compatibility.json`, validated by `schemas/v1/compatibility.schema.json`) exposing precomputed `requiredComponents`, `optionalComponents`, `requiredBy`, `runtimeServices`, `integratesWith`, and `incompatibleWith` edges for zero-compute agent lookups.

## Alternatives Considered

- **Adopting npm `semver` package:** Rejected to preserve the zero-dependency quality gate ([ADR-0003](ADR-0003-zero-dependency-node-quality-gate.md)) and because npm `semver` does not natively accept comma-separated Python-style ranges like `>=1.0.4,<1.1`.
- **Full SAT / PubGrub backtracking solver in Cycle 3:** Deferred; current registry graphs are shallow and single-version-per-component, so constraint intersection + deterministic topological sorting provides fast, explainable diagnostics without solver complexity.

## Consequences

### Positive

- Handles real cross-ecosystem version constraints (Python/PyPI, npm, OCI/SemVer) consistently in one zero-dependency module.
- Emits schema-validated, deterministic JSON plans directly consumable by AI agents and future Cycle 4 blueprint validation.

### Negative / Trade-offs

- Does not perform multi-version backtracking across historical manifest snapshots where older versions of a component had different dependency graphs (manifests in Cycle 1–3 record current dependency edges per component).

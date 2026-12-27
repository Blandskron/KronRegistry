# ADR-0003: Zero-Dependency Node.js 24 Validation and Projection Engine

- **Status:** Accepted
- **Date:** 2026-12-27
- **Owners:** KronRegistry Maintainers

## Context

KronRegistry requires automated JSON Schema validation, semantic policy enforcement, projection generation, and unit/integration tests both locally and in CI. Introducing heavy third-party dependency trees for simple JSON validation increases supply-chain risk, slows onboarding, and creates maintenance churn.

## Decision

Implement the validation engine, SemVer evaluator, projection builder, and test suite using standard **Node.js >= 24 ESM** (`node:fs/promises`, `node:path`, `node:test`, `node:assert/strict`) with **zero third-party runtime dependencies**, following the same quality-gate philosophy proven in Blandskron's `KronForge` (ADR-0003).

## Alternatives Considered

- **npm-installed `ajv` + test runner stack:** Offers full Draft 2020-12 coverage out of the box, but adds transitive npm dependencies, lockfile churn, and an installation step before local validation.
- **Python + `jsonschema` + `pytest`:** Viable, but requires virtual environment setup (`uv`/`venv`) and external packages to validate JSON contracts.

## Consequences

### Positive

- Instant zero-install execution (`npm run quality` works out of the box with Node 24 on Linux, Windows, and macOS).
- Minimal supply-chain attack surface and identical local/CI behavior.

### Negative / Trade-offs

- The internal Draft 2020-12 validator (`src/schema/validator.mjs`) covers the subset of JSON Schema keywords used by KronRegistry schemas rather than every obscure Draft 2020-12 feature (such as remote `$dynamicRef` or `unevaluatedProperties`). Any new schema keyword added in future cycles must be implemented and tested in `tests/schema-validator.test.mjs`.

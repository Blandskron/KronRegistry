# ADR-0009: Federated Static Registries, Namespace Ownership, and Automated Verification

- **Status:** Accepted
- **Date:** 2026-12-27
- **Owners:** KronRegistry Maintainers

## Context

Cycle 6 opens KronRegistry to external open-source contributors and independent third-party registries. Without enforceable namespace ownership, license allowlists, and federation isolation, a third-party submission or compromised remote catalog could spoof official identifiers (`cl.blandskron/*`), inject proprietary/unverified entries, or break consumers when one remote host goes offline.

## Decision

1. **Static Multi-Registry Federation (`schemas/v1/federation.schema.json`, `src/application/federation.mjs`):**
   - Aggregate independent KronRegistry-compatible catalogs discovered via `/.well-known/kronregistry.json` in ascending `priority` order.
   - Enforce per-registry `allowedNamespaces` fencing (`NAMESPACE_VIOLATION`), priority-based collision resolution (`NAMESPACE_COLLISION`), full JSON Schema validation of every remote manifest, same-origin SSRF guards, and fault quarantine (`REGISTRY_LOAD_FAILED`).
2. **Automated Contribution Verification (`src/domain/verification-rules.mjs`, `scripts/verify-submission.mjs`):**
   - Enforce namespace ownership rules (`cl.blandskron` reserved for official repos; `io.github.<owner>` bound to matching GitHub owner; custom reverse-DNS bound to matching domain host).
   - Enforce an OSI-approved SPDX license allowlist and exact cryptographic digest lengths (`sha256` 64 hex / `sha512` 128 hex).
   - Wire these checks directly into `npm run validate -- --strict`.
3. **Scheduled Freshness & Reachability Auditing (`src/application/freshness-auditor.mjs`, `.github/workflows/freshness-audit.yml`):**
   - Audit verification age across all components and blueprints weekly (with optional on-demand `--check-urls` upstream HTTPS reachability checks, strictly isolated from offline unit tests).

## Alternatives Considered

- **Centralized registration database with OAuth login for third parties:** Rejected to preserve the zero-server, Git-auditable architecture prior to Cycle 7 adoption gates.
- **Unrestricted remote federation without `allowedNamespaces`:** Rejected because any external mirror could shadow official components.

## Consequences

### Positive

- External organizations can participate either by submitting PRs to KronRegistry or by self-hosting a federated static registry under their own domain.
- Automated verification gates protect against namespace hijacking, license drift, malformed digests, and silent metadata staleness.

### Negative / Trade-offs

- Domain reverse-DNS verification in Cycle 6 checks host alignment on `vendor.url` / `evidence` statically rather than performing live DNS TXT record challenges; live cryptographic DNS/OIDC attestation can be layered on later without breaking `manifest.json` v1 schemas.

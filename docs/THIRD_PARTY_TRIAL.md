# Third-Party Submission & Federation Trial Evidence

**Date:** `2026-12-27`  
**Automated Evidence:** [`tests/verification-rules.test.mjs`](../tests/verification-rules.test.mjs) · [`tests/federation.test.mjs`](../tests/federation.test.mjs) · [`tests/registry-builder.test.mjs`](../tests/registry-builder.test.mjs)

This record documents the reproducible end-to-end verification trial proving that **KronRegistry** admits, validates, and federates independent third-party open-source components without modifying core code or requiring Kron dependencies.

---

## 1. Trial Scenarios Verified Automatically

| Scenario | Fixture / Input | Verified Outcome | Test Evidence |
|---|---|---|---|
| **Independent Third-Party Catalog Build** | `org.example/open-cache` (BSD-3-Clause, zero Kron references) built in isolated temp repo | Builds deterministic projections (`index.json`, `search-index.json`, `compatibility.json`, `blueprints.json`, `llms.txt`) and passes strict validation with 0 errors and 0 warnings | `tests/registry-builder.test.mjs` |
| **GitHub Namespace Submission (`io.github.acme/open-proxy`)** | Valid `io.github.acme` repo + Apache-2.0 + full 64-hex `sha256:` digest | Passes `validateContributionSubmission` with 0 errors | `tests/verification-rules.test.mjs` |
| **Namespace Hijacking Defense** | `io.github.victim/tool` pointing to `github.com/attacker/tool`; third-party claiming `cl.blandskron`; mismatched domain `com.trusted-bank` | Blocked with explicit ownership errors | `tests/verification-rules.test.mjs` |
| **Proprietary License & Truncated Hash Rejection** | `BUSL-1.1` license expression; truncated `sha256:deadbeef` digest | Rejected deterministically before merge | `tests/verification-rules.test.mjs` |
| **Multi-Registry Live HTTP Federation** | 4 simultaneous local HTTP origins: official primary (`priority: 1`) + independent `org.example` third-party registry (`priority: 50`) + malicious hijacker claiming `cl.blandskron/kroniam` (`priority: 90`) + broken 404 registry (`priority: 100`) | Merges 7 valid components (`6` official + `1` third-party `org.example/open-cache`), preserves primary `cl.blandskron/kroniam`, quarantines hijacker (`NAMESPACE_VIOLATION`) and broken source (`REGISTRY_LOAD_FAILED`) | `tests/federation.test.mjs` |
| **CLI End-to-End Verification** | `npm run federate -- <config> --json`, `npm run verify:submission -- <manifest> --json`, `npm run freshness -- --json` | All CLIs exit `0` and emit structured JSON reports | `tests/federation.test.mjs`, `tests/verification-rules.test.mjs` |

---

## 2. Reproducing the Trial Locally

```bash
npm test
npm run freshness -- --markdown
npm run verify:submission -- catalog/v1/components/cl.blandskron/kroniam/manifest.json --json
```

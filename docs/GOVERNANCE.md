# Governance, Trust Tiers, and Lifecycle Policy

This document governs component admission, namespace ownership verification, trust tiers, deprecation/yanking, and ongoing freshness audits for **KronRegistry**.

---

## 1. Trust Tiers (`governance.validation.level`)

| Tier | Scope | Admission & Verification Requirements |
|---|---|---|
| `official` | Reserved for official maintainer namespaces (e.g., `cl.blandskron`) | Verified directly against official repository + upstream registries; maintained by core KronRegistry maintainers. |
| `community` | Open-source projects contributed via PR under `io.github.<owner>` or domain reverse-DNS | Must pass `npm run verify:submission`, `npm run validate -- --strict`, namespace ownership check, OSI SPDX allowlist, and independent maintainer review. |
| `third-party` | Components hosted in federated external registries or external submissions | Must conform to `component.schema.json`, namespace fencing (`allowedNamespaces`), SPDX allowlist, and honest security disclosure (`externalAudit`, `knownLimitations`). |

> **Important:** `validation.status: "verified"` confirms manifest metadata accuracy on `verifiedAt`; it is **never** a substitute for an independent security audit (`governance.security.externalAudit`).

---

## 2. Namespace Ownership Rules

Enforced automatically in `src/domain/verification-rules.mjs` (`npm run validate -- --strict` and `npm run verify:submission`):

1. **Reserved official namespaces (`cl.blandskron`):** Restricted to `validation.level: "official"` with repositories under `https://github.com/Blandskron/`.
2. **GitHub namespaces (`io.github.<owner>`):** `vendor.repository` must resolve to `https://github.com/<owner>/...` (case-insensitive owner match), preventing impersonation across GitHub accounts.
3. **Domain reverse-DNS namespaces (e.g., `org.example`, `com.acme`):** Either `vendor.url` or a cited `governance.validation.evidence[]` URL must match the reversed domain (`example.org` or `*.example.org`).

---

## 3. Open-Source License Allowlist & Provenance

- Every component's `governance.license` SPDX expression (including `OR` / `AND` combinations) must consist exclusively of OSI-approved open-source licenses in `APPROVED_OSI_SPDX_LICENSES` (`Apache-2.0`, `MIT`, `BSD-2-Clause`, `BSD-3-Clause`, `ISC`, `MPL-2.0`, `GPL-*`, `LGPL-*`, `AGPL-*`, `EUPL-1.2`, `Unlicense`, `CC0-1.0`, `0BSD`, `Zlib`, `PostgreSQL`).
- Any package declaring a cryptographic `digest` must provide a full 64-hex `sha256:` or 128-hex `sha512:` hash.

---

## 4. Freshness, Deprecation, and Yanking Lifecycle

- **Freshness monitoring:** `.github/workflows/freshness-audit.yml` runs `npm run freshness -- --markdown` weekly (and on demand with optional `--check-urls`) to track verification age against the 90-day warning and 180-day failure thresholds.
- **Yanking a version:** Mark an individual compromised or withdrawn release with `"yanked": true` inside `versioning.versions[]`. The Cycle 3 resolver automatically excludes yanked versions and validation forbids `latestStable` from pointing to a yanked entry.
- **Deprecating or archiving a component:** Transition `lifecycle` to `"deprecated"` or `"archived"`, update `governance.validation.status` to `"deprecated"` when unmaintained, and retain historical manifest paths so existing links do not silently 404.

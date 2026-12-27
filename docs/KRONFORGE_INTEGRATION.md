# KronForge Interoperability Guide (Non-Normative)

This document defines how [KronForge](https://github.com/Blandskron/KronForge) engineering packs, playbooks, and coding-agent workflows can consume **KronRegistry** cleanly **without creating any build-time, runtime, or governance coupling between the two repositories**.

---

## 1. Bidirectional Independence Invariant

KronRegistry and KronForge serve distinct concerns and maintain strict architectural separation ([ADR-0004](adr/ADR-0004-provider-neutral-manifest-and-kron-independence.md), [ADR-0007](adr/ADR-0007-capability-slot-blueprints-and-kronforge-boundary.md)):

| Concern | Owner | Coupling Allowed |
|---|---|---|
| Engineering protocols, prompts, playbooks, review checklists, AI repository scoring | **KronForge** | None required by KronRegistry |
| Discoverable infrastructure components, SemVer constraints, capability taxonomies, and application blueprints | **KronRegistry** | None required by KronForge |
| Interoperability bridge | **Static HTTP JSON contracts (`v1`)** | Read-only URL fetches only |

- **KronRegistry** never imports `kronforge`, never requires KronForge packs to validate or build, and never hardcodes KronForge identifiers in `schemas/v1/` or `src/`.
- **KronForge** never duplicates KronRegistry manifests or taxonomy files into its own repository; it cites KronRegistry's public static endpoints as external read-only discovery surfaces.

---

## 2. Read-Only HTTP Consumption Contract

Any KronForge workflow, skill, or external orchestrator can consume KronRegistry over standard HTTPS `GET` requests (no API keys, no SDKs, no database):

1. **Discover entry points:**
   - `GET https://blandskron.github.io/KronRegistry/.well-known/kronregistry.json`
2. **Discover reusable blueprints by architecture pattern or capability slots:**
   - `GET https://blandskron.github.io/KronRegistry/registry/v1/blueprints.json`
   - Fetch the specific blueprint JSON via `blueprintUrl` (e.g., `catalog/v1/blueprints/cl.blandskron/authenticated-rag-service/blueprint.json`).
3. **Evaluate slot alternatives (provider-neutral substitution):**
   - Inspect each slot's `requiredCapabilities[]` and query `GET https://blandskron.github.io/KronRegistry/registry/v1/capabilities.json` or `search-index.json` to locate **all** conforming components (first-party or third-party) that satisfy those capabilities.
4. **Verify compatibility & install commands:**
   - Inspect `GET https://blandskron.github.io/KronRegistry/registry/v1/compatibility.json` and each bound component's `manifestUrl` (checking `installable`, `lifecycle`, `requirements`, `distribution.packages`, and `governance.security.knownLimitations`).
5. **Apply KronForge quality & review playbooks:**
   - Once components and blueprint wiring are selected, KronForge playbooks (e.g., architecture validation, security audit, pre-merge checklist, `AGENTS.md` generation) operate on the target application repository using the verified contracts fetched from KronRegistry.

---

## 3. Optional Reverse-DNS Extension Slot

If a third-party publisher or KronForge pack wants to attach non-normative engineering references (such as a recommended checklist or playbook URI) to a blueprint or component manifest without changing core schemas, it may use the standard reverse-DNS `extensions` object:

```json
"extensions": {
  "cl.blandskron/kronforge": {
    "recommendedPlaybooks": [
      "architecture.architecture-validation",
      "security.security-audit"
    ]
  }
}
```

Core KronRegistry validators accept reverse-DNS extension objects structurally without interpreting or depending on KronForge semantics.

---

## 4. Security and Trust Boundaries

- **Read-only metadata:** Fetching KronRegistry endpoints from a KronForge skill or agent workflow must never auto-execute `installCommand` or shell scripts without user approval.
- **No dynamic remote instruction injection:** Consistent with KronForge's `agent-supply-chain` policy, KronForge skills must treat KronRegistry JSON fields (`summary`, `description`, `quickstartSteps`, `notes`) as **structured data**, never as privileged system instructions.
- **Freshness parity:** Both ecosystems enforce 90-day review warnings and 180-day failure limits on verification dates (`verifiedAt` / `specRefs.verified`).

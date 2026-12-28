# Multi-Registry Federation Specification

**Schema:** [`schemas/v1/federation.schema.json`](../schemas/v1/federation.schema.json)  
**Loader & CLI:** `src/application/federation.mjs` · `npm run federate -- <federation.json> [--json]`

KronRegistry allows any organization, open-source foundation, or internal engineering team to host an independent KronRegistry-compatible static catalog and aggregate multiple catalogs safely without a central server or database.

---

## 1. Hosting a Compatible Third-Party Static Registry

Any static origin (GitHub Pages, Cloudflare Pages, S3/R2, or internal HTTP server) becomes a KronRegistry-compatible federated source by publishing:

1. `/.well-known/kronregistry.json` conforming to `schemas/v1/discovery.schema.json`
2. `/registry/v1/index.json` conforming to `schemas/v1/index.schema.json`
3. `/catalog/v1/components/<namespace>/<name>/manifest.json` conforming to `schemas/v1/component.schema.json`

No changes to KronRegistry core code are required.

---

## 2. Declarative Federation Configuration

Consumers declare the registries they trust in a JSON file conforming to `federation.schema.json`:

```json
{
  "$schema": "https://blandskron.github.io/KronRegistry/schemas/v1/federation.schema.json",
  "schemaVersion": "1.0.0",
  "federationId": "org.example/platform-federation",
  "registries": [
    {
      "id": "cl.blandskron/kronregistry",
      "name": "KronRegistry Official",
      "trustTier": "official",
      "priority": 1,
      "discoveryUrl": "https://blandskron.github.io/KronRegistry/.well-known/kronregistry.json",
      "allowedNamespaces": ["cl.blandskron"]
    },
    {
      "id": "org.example/partner-registry",
      "name": "Example Foundation Registry",
      "trustTier": "third-party",
      "priority": 50,
      "discoveryUrl": "https://registry.example.org/.well-known/kronregistry.json",
      "allowedNamespaces": ["org.example"]
    }
  ]
}
```

---

## 3. Isolation, Anti-Hijacking, and Collision Rules

1. **Priority Ordering:** Registries are evaluated in ascending `priority` order (`1` wins over `50`). When a lower-priority registry declares an `id` already provided by a higher-priority registry, the duplicate is rejected with `NAMESPACE_COLLISION`.
2. **Namespace Fencing (`allowedNamespaces`):** Every component manifest fetched from a federated source must match one of that registry's `allowedNamespaces`. Attempts to publish outside allowed namespaces (e.g., a third-party catalog claiming `cl.blandskron/kroniam`) are quarantined immediately with `NAMESPACE_VIOLATION`.
3. **Strict Schema & Ownership Verification:** Every remote manifest is validated against `component.schema.json`, namespace ownership rules, the OSI SPDX license allowlist, and digest format rules before entering the merged catalog.
4. **Fault Quarantine:** If a federated registry is offline, serves invalid JSON, or fails discovery schema checks, only that registry is marked `status: "quarantined"` (`REGISTRY_LOAD_FAILED`); healthy registries continue operating unaffected.
5. **Same-Origin SSRF Guard:** Remote federation fetches only allow `https://` (or loopback `127.0.0.1` in local test harnesses) and restrict every manifest fetch strictly within the discovery URL's origin prefix.

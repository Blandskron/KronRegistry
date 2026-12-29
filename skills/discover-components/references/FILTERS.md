# KronRegistry Search Filters Reference

Load this file on demand when advanced filtering is required for `search_components` or `kronregistry search`.

| Filter | Semantics | Example |
|---|---|---|
| `q` | BM25 exact-boundary search with taxonomy synonym expansion & light stemming | `"local RAG system"`, `"secrets manager"` |
| `capability` | Required capability ID(s) with AND semantics | `["identity.oidc.provider", "identity.rbac.multi-tenant"]` |
| `category` | Exact taxonomy category slug | `"identity-access"`, `"observability"` |
| `license` | OSI SPDX license expression | `"Apache-2.0"`, `"MIT"`, `"BSD-3-Clause"` |
| `protocol` | Supported wire protocol | `"oidc"`, `"grpc"`, `"otlp"`, `"mcp"` |
| `runtime` | Runtime environment | `"docker"`, `"python"`, `"os-binary"`, `"browser"` |
| `platform` | Target OS/CPU platform | `"linux/arm64"`, `"linux/amd64"` |
| `distribution` | Package channel | `"oci"`, `"pypi"`, `"npm"`, `"github-release"` |
| `tag` | Component tags (AND semantics) | `"self-hosted"`, `"cncf"` |
| `standard` | Declared standard | `"OpenAPI"`, `"OCI"` |
| `componentType` | Component architectural role | `"service"`, `"gateway"`, `"framework"`, `"cli"` |
| `installable` | Published installable release gate | `true` (always recommended for production) |
| `externalAudit` | Verified independent external security audit | `true` |
| `hasDigest` | Verified SHA-256/SHA-512 artifact digest present | `true` |

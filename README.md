# KronRegistry

[![npm version](https://img.shields.io/npm/v/@blandskron/kronregistry?label=npm&color=cb3837)](https://www.npmjs.com/package/@blandskron/kronregistry)
[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](https://github.com/Blandskron/KronRegistry/blob/main/LICENSE)
[![Node.js >= 24](https://img.shields.io/badge/node-%3E%3D24.0.0-339933.svg)](https://nodejs.org/)
[![Zero Runtime Dependencies](https://img.shields.io/badge/dependencies-0-brightgreen.svg)](https://github.com/Blandskron/KronRegistry/blob/main/package.json)
[![CI](https://github.com/Blandskron/KronRegistry/actions/workflows/ci.yml/badge.svg)](https://github.com/Blandskron/KronRegistry/actions/workflows/ci.yml)
[![Live Static Registry](https://img.shields.io/badge/Web%20Explorer-GitHub%20Pages-0969da.svg)](https://blandskron.github.io/KronRegistry/)
[![Official MCP Registry](https://img.shields.io/badge/MCP%20Registry-io.github.Blandskron%2Fkronregistry-6d28d9.svg)](https://registry.modelcontextprotocol.io/v0.1/servers?search=io.github.Blandskron/kronregistry)

**An open-source, provider-neutral, machine-readable infrastructure component registry, zero-dependency Node.js/TypeScript SDK, CLI, OpenAPI 3.1.0 server, and read-only MCP server for developers and AI agents.**

KronRegistry provides a standardized, statically hosted catalog that enables developers and AI coding agents (Codex, Claude Code, Gemini, Cursor) to discover, evaluate, compare, and resolve software infrastructure components by verified capabilities, versions, requirements, dependencies, compatibility, distribution channels, API contracts, and security posture.

- **Organization:** [BLANDSKRON](https://github.com/Blandskron) · [blandskron.cl](https://blandskron.cl)
- **Live Static Registry & Web Explorer:** [blandskron.github.io/KronRegistry](https://blandskron.github.io/KronRegistry/) · [`.well-known/kronregistry.json`](https://blandskron.github.io/KronRegistry/.well-known/kronregistry.json) · [`llms.txt`](https://blandskron.github.io/KronRegistry/llms.txt)
- **Packages & Registries:** [npm (`@blandskron/kronregistry`)](https://www.npmjs.com/package/@blandskron/kronregistry) · [GHCR (`ghcr.io/blandskron/kronregistry`)](https://github.com/Blandskron/KronRegistry/pkgs/container/kronregistry) · [Official MCP Registry (`io.github.Blandskron/kronregistry`)](https://registry.modelcontextprotocol.io/v0.1/servers?search=io.github.Blandskron/kronregistry)
- **License:** [Apache-2.0](https://github.com/Blandskron/KronRegistry/blob/main/LICENSE) (trademarks excluded per [NOTICE](https://github.com/Blandskron/KronRegistry/blob/main/NOTICE))
- **Current Release:** **`v1.3.0` (Stable)** — `26` Verified Components (`21` namespaces, `24` installable across all `10/10` categories with `24/24` SHA-256 digests) · `11` Multi-Provider Blueprints · `41` Capabilities · Static Knowledge Graph & PURL Lockfiles · TUF-Lite Snapshots & Trust Ladder `L0–L3` · Open Spec Conformance Kit · Zero-Dependency ESM/TS + Python/Go Clients · Unified CLI (`kronregistry`) · Read-Only MCP (`kronregistry-mcp`) & OpenAPI 3.1.0 API (`kronregistry-api`)

---

## Quick Start

Requires **Node.js >= 24** (`0` third-party runtime dependencies).

### 1. Run Immediately with `npx` (Zero Install)

```bash
# Search installable OIDC identity providers
npx -y @blandskron/kronregistry search --capability identity.oidc.provider --installable --json

# Inspect a component using the token-efficient install view (coordinates, digest, security notice)
npx -y @blandskron/kronregistry get cl.blandskron/kroniam --view install --json

# Resolve transitive dependencies, SemVer constraints, and common platforms
npx -y @blandskron/kronregistry resolve cl.blandskron/kronrag --include-optional --json

# Evaluate a multi-provider blueprint with a live third-party slot swap
npx -y @blandskron/kronregistry blueprint cl.blandskron/governed-mcp-agent-gateway \
  --bind identity-provider=org.keycloak/keycloak --include-optional --json

# Start the read-only MCP stdio server (offline bundled catalog or --remote HTTPS mirror)
npx -y -p @blandskron/kronregistry kronregistry-mcp

# Start the local stateless OpenAPI 3.1.0 HTTP API & Web Explorer on http://127.0.0.1:8787
npx -y -p @blandskron/kronregistry kronregistry-api
```

### 2. Use as a Zero-Dependency Node.js / TypeScript ESM SDK

```bash
npm install @blandskron/kronregistry
```

```js
import {
  getComponent,
  listBlueprints,
  resolveBlueprint,
  searchCatalog,
} from '@blandskron/kronregistry';

// Multi-facet search over the bundled static index (zero network calls required)
const oidcProviders = await searchCatalog({
  capability: 'identity.oidc.provider',
  installable: true,
});

// Evaluate a blueprint and swap KronIAM for Keycloak declaratively
const plan = await resolveBlueprint('cl.blandskron/authenticated-rag-service', {
  strictInstallable: true,
  slotOverrides: { 'identity-provider': 'org.keycloak/keycloak@>=26.0.0' },
});

// Inspect full canonical manifest including distribution digests and security knownLimitations
const kronrag = await getComponent('cl.blandskron/kronrag');
const blueprints = await listBlueprints();
```

Full TypeScript declarations (`types/index.d.ts`) are bundled automatically. Subpath imports `@blandskron/kronregistry/mcp` and `@blandskron/kronregistry/api` are also exported.

### 3. Connect to AI Coding Agents via Read-Only MCP

**Via `npx` (Claude Code / Cursor / Codex / Generic MCP):**

```json
{
  "mcpServers": {
    "kronregistry": {
      "command": "npx",
      "args": ["-y", "-p", "@blandskron/kronregistry", "kronregistry-mcp"]
    }
  }
}
```

**Via multi-arch OCI container (GHCR):**

```bash
docker run -i --rm ghcr.io/blandskron/kronregistry:1.3.0
```

Exposes six strictly read-only, idempotent MCP tools (`search_components`, `get_component`, `list_capabilities`, `resolve_stack`, `list_blueprints`, `resolve_capabilities`) and `kronregistry://` MCP resources/templates.

---

## Design Principles

1. **Static-first, zero server overhead:** Canonical JSON manifests + JSON Schema Draft 2020-12 + deterministically generated static projections compatible with GitHub Pages and any CDN. No database or always-on backend is required.
2. **Agent-First discovery:** Exposes [`.well-known/kronregistry.json`](https://blandskron.github.io/KronRegistry/.well-known/kronregistry.json), [`llms.txt`](https://blandskron.github.io/KronRegistry/llms.txt), compact [`registry/v1/index.json`](https://blandskron.github.io/KronRegistry/registry/v1/index.json), and inverted capability/category indexes so agents evaluate components within a minimal token budget.
3. **Open standards over reinvention:** Delegates artifact hosting to established registries (OCI/Docker Hub, Quay.io, npm, PyPI, GitHub Releases) instead of duplicating binary storage. See [Architecture](https://github.com/Blandskron/KronRegistry/blob/main/docs/ARCHITECTURE.md).
4. **Provider-neutral & Kron-independent:** Component manifests use reverse-DNS namespaces (e.g., `org.example/open-cache`, `io.github.<owner>/<name>`, `cl.blandskron/kroniam`) and carry zero mandatory coupling to Kron products or to [KronForge](https://github.com/Blandskron/KronForge).
5. **Verifiable truth only:** No fabricated versions, capabilities, or security audits. Under-construction components are explicitly flagged (`lifecycle: "in-development"`, `installable: false`, `latest: null`) so agents never hallucinate nonexistent installs.

---

## Registered Catalog (26 Verified Components across All 10 Categories)

All registered entries were verified directly against their official GitHub repositories and upstream package registries (Docker Hub, Quay.io, PyPI, npm, GitHub Releases) with OSI-approved SPDX licenses and SHA-256 provenance digests (latest verification `2026-12-29`).

| Component | ID | Tier | Category | Lifecycle | Latest | Installable | Primary Distribution | License | Validation |
|---|---|---|---|---|---|---|---|---|---|
| **KronIAM** | [`cl.blandskron/kroniam`](https://github.com/Blandskron/KronRegistry/blob/main/catalog/v1/components/cl.blandskron/kroniam/manifest.json) | `official` | `identity-access` | `stable` | `1.1.0` | Yes | OCI (`blandskron/kroniam`) | Apache-2.0 | `verified` |
| **Keycloak** | [`org.keycloak/keycloak`](https://github.com/Blandskron/KronRegistry/blob/main/catalog/v1/components/org.keycloak/keycloak/manifest.json) | `community` | `identity-access` | `stable` | `26.8.4` | Yes | OCI (`quay.io/keycloak/keycloak`) | Apache-2.0 | `verified` |
| **Agnara** | [`cl.blandskron/agnara`](https://github.com/Blandskron/KronRegistry/blob/main/catalog/v1/components/cl.blandskron/agnara/manifest.json) | `official` | `backend-framework` | `stable` | `1.0.4` | Yes | PyPI (`agnara` + 6 adapters) | Apache-2.0 | `verified` |
| **KronRAG** | [`cl.blandskron/kronrag`](https://github.com/Blandskron/KronRegistry/blob/main/catalog/v1/components/cl.blandskron/kronrag/manifest.json) | `official` | `knowledge-retrieval` | `beta` | `0.3.0` | Yes | OCI (`blandskron/kronrag`) | Apache-2.0 | `verified` |
| **Qdrant** | [`tech.qdrant/qdrant`](https://github.com/Blandskron/KronRegistry/blob/main/catalog/v1/components/tech.qdrant/qdrant/manifest.json) | `community` | `data-storage` | `stable` | `1.21.0` | Yes | OCI (`docker.io/qdrant/qdrant`) | Apache-2.0 | `verified` |
| **Milvus** | [`io.milvus/milvus`](https://github.com/Blandskron/KronRegistry/blob/main/catalog/v1/components/io.milvus/milvus/manifest.json) | `community` | `data-storage` | `stable` | `3.0.8` | Yes | OCI (`docker.io/milvusdb/milvus`) | Apache-2.0 | `verified` |
| **Valkey** | [`io.valkey/valkey`](https://github.com/Blandskron/KronRegistry/blob/main/catalog/v1/components/io.valkey/valkey/manifest.json) | `community` | `data-storage` | `stable` | `9.2.2` | Yes | OCI (`docker.io/valkey/valkey`) | BSD-3-Clause | `verified` |
| **NATS Server** | [`io.nats/nats-server`](https://github.com/Blandskron/KronRegistry/blob/main/catalog/v1/components/io.nats/nats-server/manifest.json) | `community` | `data-storage` | `stable` | `2.15.4` | Yes | OCI (`docker.io/library/nats`) | Apache-2.0 | `verified` |
| **Apache Kafka** | [`org.apache/kafka`](https://github.com/Blandskron/KronRegistry/blob/main/catalog/v1/components/org.apache/kafka/manifest.json) | `community` | `data-storage` | `stable` | `4.4.0` | Yes | OCI (`docker.io/apache/kafka`) | Apache-2.0 | `verified` |
| **Ollama** | [`com.ollama/ollama`](https://github.com/Blandskron/KronRegistry/blob/main/catalog/v1/components/com.ollama/ollama/manifest.json) | `community` | `llm-gateway` | `beta` | `0.40.26` | Yes | OCI (`docker.io/ollama/ollama`) | MIT | `verified` |
| **vLLM** | [`ai.vllm/vllm`](https://github.com/Blandskron/KronRegistry/blob/main/catalog/v1/components/ai.vllm/vllm/manifest.json) | `community` | `llm-gateway` | `beta` | `0.36.0` | Yes | OCI (`docker.io/vllm/vllm-openai`) | Apache-2.0 | `verified` |
| **Agentgateway** | [`dev.agentgateway/agentgateway`](https://github.com/Blandskron/KronRegistry/blob/main/catalog/v1/components/dev.agentgateway/agentgateway/manifest.json) | `community` | `mcp-gateway` | `stable` | `1.8.1` | Yes | GitHub Releases (`agentgateway/agentgateway`) | Apache-2.0 | `verified` |
| **Prometheus** | [`io.prometheus/prometheus`](https://github.com/Blandskron/KronRegistry/blob/main/catalog/v1/components/io.prometheus/prometheus/manifest.json) | `community` | `observability` | `stable` | `3.17.0` | Yes | OCI (`docker.io/prom/prometheus`) | Apache-2.0 | `verified` |
| **OpenTelemetry Collector** | [`io.opentelemetry/opentelemetry-collector`](https://github.com/Blandskron/KronRegistry/blob/main/catalog/v1/components/io.opentelemetry/opentelemetry-collector/manifest.json) | `community` | `observability` | `beta` | `0.167.0` | Yes | OCI (`docker.io/otel/opentelemetry-collector-contrib`) | Apache-2.0 | `verified` |
| **Jaeger** | [`io.jaegertracing/jaeger`](https://github.com/Blandskron/KronRegistry/blob/main/catalog/v1/components/io.jaegertracing/jaeger/manifest.json) | `community` | `observability` | `stable` | `2.23.0` | Yes | OCI (`docker.io/jaegertracing/jaeger`) | Apache-2.0 | `verified` |
| **Grafana** | [`com.grafana/grafana`](https://github.com/Blandskron/KronRegistry/blob/main/catalog/v1/components/com.grafana/grafana/manifest.json) | `community` | `observability` | `stable` | `13.4.1` | Yes | OCI (`docker.io/grafana/grafana`) | AGPL-3.0-only | `verified` |
| **Open Policy Agent (OPA)** | [`org.openpolicyagent/opa`](https://github.com/Blandskron/KronRegistry/blob/main/catalog/v1/components/org.openpolicyagent/opa/manifest.json) | `community` | `security` | `stable` | `1.23.3` | Yes | OCI (`docker.io/openpolicyagent/opa`) | Apache-2.0 | `verified` |
| **OpenBao** | [`org.openbao/openbao`](https://github.com/Blandskron/KronRegistry/blob/main/catalog/v1/components/org.openbao/openbao/manifest.json) | `community` | `security` | `stable` | `2.7.4` | Yes | OCI (`docker.io/openbao/openbao`) | MPL-2.0 | `verified` |
| **Trivy** | [`io.github.aquasecurity/trivy`](https://github.com/Blandskron/KronRegistry/blob/main/catalog/v1/components/io.github.aquasecurity/trivy/manifest.json) | `community` | `security` | `beta` | `0.77.0` | Yes | OCI (`docker.io/aquasec/trivy`) | Apache-2.0 | `verified` |
| **Caddy** | [`com.caddyserver/caddy`](https://github.com/Blandskron/KronRegistry/blob/main/catalog/v1/components/com.caddyserver/caddy/manifest.json) | `community` | `security` | `stable` | `2.11.9` | Yes | OCI (`docker.io/library/caddy`) | Apache-2.0 | `verified` |
| **Sigstore Cosign** | [`io.github.sigstore/cosign`](https://github.com/Blandskron/KronRegistry/blob/main/catalog/v1/components/io.github.sigstore/cosign/manifest.json) | `community` | `developer-tools` | `stable` | `3.1.7` | Yes | GitHub Releases (`sigstore/cosign`) | Apache-2.0 | `verified` |
| **OpenTofu** | [`org.opentofu/opentofu`](https://github.com/Blandskron/KronRegistry/blob/main/catalog/v1/components/org.opentofu/opentofu/manifest.json) | `community` | `developer-tools` | `stable` | `1.13.13` | Yes | GitHub Releases (`opentofu/opentofu`) | MPL-2.0 | `verified` |
| **MLflow** | [`org.mlflow/mlflow`](https://github.com/Blandskron/KronRegistry/blob/main/catalog/v1/components/org.mlflow/mlflow/manifest.json) | `community` | `developer-tools` | `stable` | `3.19.0` | Yes | PyPI (`mlflow`) | Apache-2.0 | `verified` |
| **KronDesignSystem** | [`cl.blandskron/krondesignsystem`](https://github.com/Blandskron/KronRegistry/blob/main/catalog/v1/components/cl.blandskron/krondesignsystem/manifest.json) | `official` | `design-system` | `alpha` | `0.1.0-alpha.1` | Yes | npm (`@blandskron/design-system`) | MIT | `verified` |
| **KronLLM** | [`cl.blandskron/kronllm`](https://github.com/Blandskron/KronRegistry/blob/main/catalog/v1/components/cl.blandskron/kronllm/manifest.json) | `official` | `llm-gateway` | `in-development` | _unreleased_ | No | Git source (E0 foundation) | Apache-2.0 | `provisional` |
| **KronMCP** | [`cl.blandskron/kronmcp`](https://github.com/Blandskron/KronRegistry/blob/main/catalog/v1/components/cl.blandskron/kronmcp/manifest.json) | `official` | `mcp-gateway` | `in-development` | _unreleased_ | No | Git source (E1 in progress; requires `agnara>=1.0.4,<1.1`) | Apache-2.0 | `provisional` |

---

## Reusable Multi-Provider Blueprints (11 Verified Architectures)

Every blueprint declares functional capability slots rather than hardcoded vendor lock-in. Any conforming component can substitute any slot via `--bind slot=componentId` or `slotOverrides`.

| Blueprint | Maturity | Default Stack & Swappable Slots |
|---|---|---|
| [`cl.blandskron/authenticated-rag-service`](https://github.com/Blandskron/KronRegistry/blob/main/catalog/v1/blueprints/cl.blandskron/authenticated-rag-service/blueprint.json) | `beta` | KronIAM (↔ Keycloak) + KronRAG |
| [`cl.blandskron/authenticated-web-application`](https://github.com/Blandskron/KronRegistry/blob/main/catalog/v1/blueprints/cl.blandskron/authenticated-web-application/blueprint.json) | `stable` | KronIAM (↔ Keycloak) + Agnara + optional Valkey (↔ NATS) & KronDesignSystem |
| [`cl.blandskron/dual-surface-capability-service`](https://github.com/Blandskron/KronRegistry/blob/main/catalog/v1/blueprints/cl.blandskron/dual-surface-capability-service/blueprint.json) | `stable` | Agnara (HTTP + MCP) + optional KronIAM (↔ Keycloak) & KronDesignSystem |
| [`cl.blandskron/local-ai-rag-stack`](https://github.com/Blandskron/KronRegistry/blob/main/catalog/v1/blueprints/cl.blandskron/local-ai-rag-stack/blueprint.json) | `beta` | Ollama (↔ vLLM) + Qdrant (↔ Milvus) + optional Valkey (↔ NATS) — 100% swappable |
| [`cl.blandskron/governed-observable-service`](https://github.com/Blandskron/KronRegistry/blob/main/catalog/v1/blueprints/cl.blandskron/governed-observable-service/blueprint.json) | `stable` | KronIAM (↔ Keycloak) + Agnara + OPA + Prometheus + optional OpenBao |
| [`cl.blandskron/governed-mcp-agent-gateway`](https://github.com/Blandskron/KronRegistry/blob/main/catalog/v1/blueprints/cl.blandskron/governed-mcp-agent-gateway/blueprint.json) | `stable` | Agentgateway + KronIAM (↔ Keycloak) + OPA + optional Prometheus |
| [`cl.blandskron/open-observability-stack`](https://github.com/Blandskron/KronRegistry/blob/main/catalog/v1/blueprints/cl.blandskron/open-observability-stack/blueprint.json) | `beta` | OpenTelemetry Collector + Prometheus + Jaeger (100% CNCF) |
| [`cl.blandskron/supply-chain-hardened-delivery`](https://github.com/Blandskron/KronRegistry/blob/main/catalog/v1/blueprints/cl.blandskron/supply-chain-hardened-delivery/blueprint.json) | `beta` | OpenTofu + Trivy + OPA + Cosign + optional OpenBao |
| [`cl.blandskron/event-driven-streaming-platform`](https://github.com/Blandskron/KronRegistry/blob/main/catalog/v1/blueprints/cl.blandskron/event-driven-streaming-platform/blueprint.json) | `stable` | Apache Kafka (↔ NATS) + Caddy + Prometheus + optional Grafana & Valkey |
| [`cl.blandskron/scientific-ml-experiment-platform`](https://github.com/Blandskron/KronRegistry/blob/main/catalog/v1/blueprints/cl.blandskron/scientific-ml-experiment-platform/blueprint.json) | `beta` | MLflow + Ollama (↔ vLLM) + Qdrant (↔ Milvus) + optional Prometheus & Grafana |
| [`cl.blandskron/secure-multi-agent-edge-platform`](https://github.com/Blandskron/KronRegistry/blob/main/catalog/v1/blueprints/cl.blandskron/secure-multi-agent-edge-platform/blueprint.json) | `stable` | Caddy + Agentgateway + Keycloak (↔ KronIAM) + OPA + NATS (↔ Kafka) + optional Jaeger & Grafana |

---

## Local Development & Verification

KronRegistry uses a **zero-dependency Node.js >= 24** toolchain so local validation and CI run identically without third-party package installation.

```bash
# Regenerate deterministic static projections (registry/v1/*, .well-known/kronregistry.json, llms.txt)
npm run build

# Validate JSON Schemas, manifests, taxonomy, dependency graph, freshness, skills, and parity
npm run validate -- --strict

# Multi-facet discovery search, resolution, and blueprint evaluation
npm run search -- --capability identity.oidc.provider --installable --json
npm run resolve -- cl.blandskron/kronrag --include-optional --json
npm run blueprint -- cl.blandskron/authenticated-rag-service --json

# Run read-only MCP stdio server or stateless OpenAPI 3.1.0 HTTP API & Web Explorer
npm run mcp
npm run api

# Verify a submission, run freshness/URL audit, upstream monitor, OSV audit, federation, conformance, or benchmarks
npm run verify:submission -- catalog/v1/components/cl.blandskron/kroniam/manifest.json --json
npm run freshness -- --markdown
npm run upstream -- --markdown
npm run osv:audit -- --markdown
npm run federate -- examples/federation.example.json --json
npm run conformance
npm run bench

# Run full quality gate (strict validate + test suite + static HTTP smoke)
npm run quality
```

---

## Documentation Index

| Document | Purpose |
|---|---|
| [Open Registry Specification v1.0](https://github.com/Blandskron/KronRegistry/blob/main/docs/SPECIFICATION.md) | Vendor-neutral RFC-2119 specification and Core/Security/Composition conformance levels for independent registries |
| [Architecture](https://github.com/Blandskron/KronRegistry/blob/main/docs/ARCHITECTURE.md) | Static JSON + GitHub Pages design, standards alignment, SOLID modules, URL contracts, and independence boundaries |
| [Manifest & Blueprint Specification v1](https://github.com/Blandskron/KronRegistry/blob/main/docs/MANIFEST_SPEC.md) | Normative component manifest & capability-slot blueprint contracts, semantic rules, versioning honesty, freshness, and extension slots |
| [Agent, MCP & Interoperability Guide](https://github.com/Blandskron/KronRegistry/blob/main/docs/AGENT_GUIDE.md) | Discovery workflow, 1-step IDE/agent MCP setup, portable Agent Skills, Python/Go stdlib clients, and OWASP guardrails |
| [Governance, Federation & Operations](https://github.com/Blandskron/KronRegistry/blob/main/docs/GOVERNANCE.md) | Trust Ladder L0–L3, namespace ownership, OSI SPDX allowlist, TUF-lite federation, OSV auditing, and hosting posture |
| [Architectural Decisions (ADRs)](https://github.com/Blandskron/KronRegistry/blob/main/docs/DECISIONS.md) | Single consolidated record of technical decisions (ADR-0001 through ADR-0013) |
| [Roadmap](https://github.com/Blandskron/KronRegistry/blob/main/ROADMAP.md) | Unified roadmap covering completed baselines, Track A/B operations, and Track C adoption gates |
| [Contributing](https://github.com/Blandskron/KronRegistry/blob/main/CONTRIBUTING.md) | How to add or update first-party and third-party components |
| [Security](https://github.com/Blandskron/KronRegistry/blob/main/SECURITY.md) | Vulnerability reporting, trust boundaries, and manifest verification rules |
| [Changelog](https://github.com/Blandskron/KronRegistry/blob/main/CHANGELOG.md) | Versioned project history |

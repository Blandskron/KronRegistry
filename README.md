# KronRegistry

**An open-source, provider-neutral, machine-readable infrastructure component registry for developers and AI agents.**

KronRegistry provides a standardized, statically hosted catalog that enables developers and coding agents (such as Codex, Claude Code, and Gemini) to discover, evaluate, compare, and integrate software infrastructure components by verified capabilities, versions, requirements, dependencies, compatibility, distribution channels, API contracts, and governance posture.

- **Organization:** [BLANDSKRON](https://github.com/Blandskron) · [blandskron.cl](https://blandskron.cl)
- **Live Static Registry & Web Explorer:** [blandskron.github.io/KronRegistry](https://blandskron.github.io/KronRegistry/) · [`.well-known/kronregistry.json`](https://blandskron.github.io/KronRegistry/.well-known/kronregistry.json) · [`llms.txt`](https://blandskron.github.io/KronRegistry/llms.txt)
- **License:** [Apache-2.0](LICENSE) (trademarks excluded per [NOTICE](NOTICE))
- **Current Release:** **`v1.0.0` (Stable)** — 22 Verified Components (`17` namespaces, `20` installable across all `10` categories) · 8 Multi-Provider Blueprints · 38 Capabilities · Live GitHub Pages Explorer · Read-Only MCP Server & Skills · Federation & Governance · OpenAPI 3.1.0 Read-Only API & Advisory Release Monitor

---

## Design Principles

1. **Static-first, zero server overhead:** Canonical JSON manifests + JSON Schema Draft 2020-12 + deterministically generated static projections compatible with GitHub Pages and any CDN. No database or always-on backend is required.
2. **Agent-First discovery:** Exposes [`.well-known/kronregistry.json`](.well-known/kronregistry.json), [`llms.txt`](llms.txt), compact [`registry/v1/index.json`](registry/v1/index.json), and inverted capability/category indexes so agents can evaluate components within a minimal token budget.
3. **Open standards over reinvention:** Delegates artifact hosting to established registries (OCI/Docker Hub, npm, PyPI, GitHub Releases) instead of duplicating binary storage. See [Architecture](docs/ARCHITECTURE.md).
4. **Provider-neutral & Kron-independent:** Component manifests use reverse-DNS namespaces (e.g., `org.example/open-cache`, `cl.blandskron/kroniam`) and carry zero mandatory coupling to Kron products or to [KronForge](https://github.com/Blandskron/KronForge).
5. **Verifiable truth only:** No fabricated versions, capabilities, or compatibility claims. Under-construction components are explicitly flagged (`lifecycle: "in-development"`, `installable: false`, `latest: null`) so agents never hallucinate nonexistent installs.

---

## Registered Catalog (22 Verified Components)

All registered entries were verified directly against their official GitHub repositories and upstream package registries (Docker Hub, Quay.io, PyPI, npm, GitHub Releases) (latest verification `2026-12-28`).

| Component | ID | Tier | Category | Lifecycle | Latest | Installable | Primary Distribution | License | Validation |
|---|---|---|---|---|---|---|---|---|---|
| **KronIAM** | [`cl.blandskron/kroniam`](catalog/v1/components/cl.blandskron/kroniam/manifest.json) | `official` | `identity-access` | `stable` | `1.1.0` | Yes | OCI (`blandskron/kroniam`) | Apache-2.0 | `verified` |
| **Keycloak** | [`org.keycloak/keycloak`](catalog/v1/components/org.keycloak/keycloak/manifest.json) | `community` | `identity-access` | `stable` | `26.8.4` | Yes | OCI (`quay.io/keycloak/keycloak`) | Apache-2.0 | `verified` |
| **Agnara** | [`cl.blandskron/agnara`](catalog/v1/components/cl.blandskron/agnara/manifest.json) | `official` | `backend-framework` | `stable` | `1.0.4` | Yes | PyPI (`agnara` + 6 adapters) | Apache-2.0 | `verified` |
| **KronRAG** | [`cl.blandskron/kronrag`](catalog/v1/components/cl.blandskron/kronrag/manifest.json) | `official` | `knowledge-retrieval` | `beta` | `0.3.0` | Yes | OCI (`blandskron/kronrag`) | Apache-2.0 | `verified` |
| **Qdrant** | [`tech.qdrant/qdrant`](catalog/v1/components/tech.qdrant/qdrant/manifest.json) | `community` | `data-storage` | `stable` | `1.21.0` | Yes | OCI (`docker.io/qdrant/qdrant`) | Apache-2.0 | `verified` |
| **Milvus** | [`io.milvus/milvus`](catalog/v1/components/io.milvus/milvus/manifest.json) | `community` | `data-storage` | `stable` | `3.0.8` | Yes | OCI (`docker.io/milvusdb/milvus`) | Apache-2.0 | `verified` |
| **Valkey** | [`io.valkey/valkey`](catalog/v1/components/io.valkey/valkey/manifest.json) | `community` | `data-storage` | `stable` | `9.2.2` | Yes | OCI (`docker.io/valkey/valkey`) | BSD-3-Clause | `verified` |
| **NATS Server** | [`io.nats/nats-server`](catalog/v1/components/io.nats/nats-server/manifest.json) | `community` | `data-storage` | `stable` | `2.15.4` | Yes | OCI (`docker.io/library/nats`) | Apache-2.0 | `verified` |
| **Ollama** | [`com.ollama/ollama`](catalog/v1/components/com.ollama/ollama/manifest.json) | `community` | `llm-gateway` | `beta` | `0.40.26` | Yes | OCI (`docker.io/ollama/ollama`) | MIT | `verified` |
| **vLLM** | [`ai.vllm/vllm`](catalog/v1/components/ai.vllm/vllm/manifest.json) | `community` | `llm-gateway` | `beta` | `0.36.0` | Yes | OCI (`docker.io/vllm/vllm-openai`) | Apache-2.0 | `verified` |
| **Agentgateway** | [`dev.agentgateway/agentgateway`](catalog/v1/components/dev.agentgateway/agentgateway/manifest.json) | `community` | `mcp-gateway` | `stable` | `1.8.1` | Yes | GitHub Releases (`agentgateway/agentgateway`) | Apache-2.0 | `verified` |
| **Prometheus** | [`io.prometheus/prometheus`](catalog/v1/components/io.prometheus/prometheus/manifest.json) | `community` | `observability` | `stable` | `3.17.0` | Yes | OCI (`docker.io/prom/prometheus`) | Apache-2.0 | `verified` |
| **OpenTelemetry Collector** | [`io.opentelemetry/opentelemetry-collector`](catalog/v1/components/io.opentelemetry/opentelemetry-collector/manifest.json) | `community` | `observability` | `beta` | `0.167.0` | Yes | OCI (`docker.io/otel/opentelemetry-collector-contrib`) | Apache-2.0 | `verified` |
| **Jaeger** | [`io.jaegertracing/jaeger`](catalog/v1/components/io.jaegertracing/jaeger/manifest.json) | `community` | `observability` | `stable` | `2.23.0` | Yes | OCI (`docker.io/jaegertracing/jaeger`) | Apache-2.0 | `verified` |
| **Open Policy Agent (OPA)** | [`org.openpolicyagent/opa`](catalog/v1/components/org.openpolicyagent/opa/manifest.json) | `community` | `security` | `stable` | `1.23.3` | Yes | OCI (`docker.io/openpolicyagent/opa`) | Apache-2.0 | `verified` |
| **OpenBao** | [`org.openbao/openbao`](catalog/v1/components/org.openbao/openbao/manifest.json) | `community` | `security` | `stable` | `2.7.4` | Yes | OCI (`docker.io/openbao/openbao`) | MPL-2.0 | `verified` |
| **Trivy** | [`io.github.aquasecurity/trivy`](catalog/v1/components/io.github.aquasecurity/trivy/manifest.json) | `community` | `security` | `beta` | `0.77.0` | Yes | OCI (`docker.io/aquasec/trivy`) | Apache-2.0 | `verified` |
| **Sigstore Cosign** | [`io.github.sigstore/cosign`](catalog/v1/components/io.github.sigstore/cosign/manifest.json) | `community` | `developer-tools` | `stable` | `3.1.7` | Yes | GitHub Releases (`sigstore/cosign`) | Apache-2.0 | `verified` |
| **OpenTofu** | [`org.opentofu/opentofu`](catalog/v1/components/org.opentofu/opentofu/manifest.json) | `community` | `developer-tools` | `stable` | `1.13.13` | Yes | GitHub Releases (`opentofu/opentofu`) | MPL-2.0 | `verified` |
| **KronDesignSystem** | [`cl.blandskron/krondesignsystem`](catalog/v1/components/cl.blandskron/krondesignsystem/manifest.json) | `official` | `design-system` | `alpha` | `0.1.0-alpha.1` | Yes | npm (`@blandskron/design-system`) | MIT | `verified` |
| **KronLLM** | [`cl.blandskron/kronllm`](catalog/v1/components/cl.blandskron/kronllm/manifest.json) | `official` | `llm-gateway` | `in-development` | _unreleased_ | No | Git source (E0 foundation) | Apache-2.0 | `provisional` |
| **KronMCP** | [`cl.blandskron/kronmcp`](catalog/v1/components/cl.blandskron/kronmcp/manifest.json) | `official` | `mcp-gateway` | `in-development` | _unreleased_ | No | Git source (E1 in progress; requires `agnara>=1.0.4,<1.1`) | Apache-2.0 | `provisional` |

---

## For AI Agents

Start with the machine-readable discovery entry points (see [Agent Integration Guide](docs/AGENT_GUIDE.md)):

1. Read [`.well-known/kronregistry.json`](.well-known/kronregistry.json) or [`llms.txt`](llms.txt) to locate canonical endpoints and schemas.
2. Fetch [`registry/v1/index.json`](registry/v1/index.json) (compact summary of all components) or [`registry/v1/capabilities.json`](registry/v1/capabilities.json) (inverted capability index).
3. Filter by `installable: true`, `lifecycle`, `license`, and required `capabilities`.
4. Fetch the specific component's full `manifest.json` before recommending or installing it, and always check `governance.security.knownLimitations`.

---

## Local Development & Verification

KronRegistry uses a **zero-dependency Node.js >= 24** toolchain so local validation and CI run identically without third-party package installation.

```bash
# Regenerate static projections (registry/v1/*, .well-known/kronregistry.json, llms.txt)
npm run build

# Validate JSON Schemas, manifests, taxonomy, dependency graph, freshness, and projection parity
npm run validate -- --strict

# Strict machine-readable JSON validation output
npm run validate:json -- --strict

# Multi-facet discovery search (human or --json)
npm run search -- --capability identity.oidc.provider --installable --json

# Resolve transitive dependencies, version constraints, platforms, and optional integrations
npm run resolve -- cl.blandskron/kronrag --include-optional --json

# List or evaluate reusable capability-slot application blueprints (supports --bind slot=comp)
npm run blueprint -- cl.blandskron/authenticated-rag-service --json

# Start read-only Model Context Protocol (MCP) server over stdio
npm run mcp

# Start stateless read-only HTTP API (OpenAPI 3.1.0) & Web Catalog Explorer locally
npm run api

# Verify a component manifest submission (namespace ownership, SPDX allowlist, digests)
npm run verify:submission -- catalog/v1/components/cl.blandskron/kroniam/manifest.json --json

# Audit verification freshness across all components and blueprints
npm run freshness -- --markdown

# Check upstream OCI/PyPI/npm/GitHub releases (advisory, human-reviewed only)
npm run upstream -- --markdown

# Load and isolate a federated multi-registry configuration
npm run federate -- examples/federation.example.json --json

# Verify GitHub Pages static surface over local loopback HTTP
npm run smoke

# Run unit and integration test suite
npm test

# Run full quality gate (strict validate + tests + static HTTP smoke)
npm run quality
```

---

## Project Structure

```text
KronRegistry/
├── .github/workflows/
│   ├── ci.yml                      # Cross-platform CI quality gate (Linux, Windows, macOS)
│   ├── pages.yml                   # Static GitHub Pages publishing workflow (portal + static JSON)
│   ├── freshness-audit.yml         # Scheduled weekly freshness & optional URL audit workflow
│   └── upstream-monitor.yml        # Scheduled weekly advisory upstream release monitor
├── index.html & portal/            # Accessible static-first Web Catalog Explorer (zero CDN, zero innerHTML)
├── api/v1/openapi.json             # OpenAPI 3.1.0 specification for stateless read-only HTTP API
├── .well-known/kronregistry.json   # Generated RFC 8615 static discovery document
├── catalog/v1/
│   ├── taxonomy.json               # Canonical categories & functional capability vocabulary
│   ├── components/<ns>/<name>/     # Canonical versioned component manifests
│   └── blueprints/<ns>/<name>/     # Canonical capability-slot application blueprints
├── registry/v1/                    # Generated deterministic static projections
│   ├── index.json                  # Compact catalog index
│   ├── search-index.json           # Normalized search tokens and multi-facet counts
│   ├── compatibility.json          # Precomputed dependency, integration & platform matrix
│   ├── blueprints.json             # Reusable application blueprints catalog index
│   ├── capabilities.json           # Inverted capability index
│   └── categories.json             # Category-grouped catalog index
├── schemas/v1/                     # JSON Schema Draft 2020-12 contracts (10 schemas)
├── skills/                         # Portable Agent Skills (discover-components, evaluate-stack, author-manifest)
├── server.json                     # Official MCP Registry server.json manifest
├── src/                            # Modular SOLID engine (config, io, schema, domain, application, mcp, api)
├── scripts/                        # Zero-dependency CLIs (build, validate, search, resolve, blueprint, mcp, api, federate, freshness, upstream, verify, smoke)
├── tests/                          # Full automated test suites (unit, rules, MCP, API, portal, skills, federation, release-monitor, smoke, integration)
├── docs/                           # Architecture, Manifest Spec, Agent Guide (MCP/Skills/Interop), Governance (Federation/Ops), ADRs (0001-0010)
├── llms.txt                        # Generated Agent-First root map
├── AGENTS.md                       # Operating rules for coding agents
├── CONTRIBUTING.md                 # Contribution guidelines and review gates
├── ROADMAP.md                      # Unified project roadmap (Stage 1 closed, Stage 2 backlog)
└── SECURITY.md                     # Security policy and supply-chain boundaries
```

---

## Documentation Index

| Document | Purpose |
|---|---|
| [Architecture](docs/ARCHITECTURE.md) | Static JSON + GitHub Pages design, standards alignment, SOLID modules, URL contracts, and independence boundaries |
| [Manifest Specification v1](docs/MANIFEST_SPEC.md) | Normative schema reference, semantic rules, versioning honesty, freshness, and extension slots |
| [Agent, MCP & Interoperability Guide](docs/AGENT_GUIDE.md) | Discovery workflow, read-only MCP server setup, portable Agent Skills, OWASP guardrails, and external orchestrator/KronForge read-only HTTP contract |
| [Governance, Federation & Operations](docs/GOVERNANCE.md) | Trust tiers, namespace ownership, OSI SPDX allowlist, multi-registry federation, hosting cost envelope, OpenAPI HTTP API, and scheduled workflows |
| [Architectural Decision Records](docs/adr/README.md) | Recorded technical decisions (ADR-0001 through ADR-0010) |
| [Roadmap](ROADMAP.md) | Unified roadmap covering closed Stage 1 foundation and Stage 2 growth & adoption triggers |
| [Contributing](CONTRIBUTING.md) | How to add or update first-party and third-party components |
| [Security](SECURITY.md) | Vulnerability reporting, trust boundaries, and manifest verification rules |
| [Changelog](CHANGELOG.md) | Versioned project history |

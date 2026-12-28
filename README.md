# KronRegistry

**An open-source, provider-neutral, machine-readable infrastructure component registry for developers and AI agents.**

KronRegistry provides a standardized, statically hosted catalog that enables developers and coding agents (such as Codex, Claude Code, and Gemini) to discover, evaluate, compare, and integrate software infrastructure components by verified capabilities, versions, requirements, dependencies, compatibility, distribution channels, API contracts, and governance posture.

- **Organization:** [BLANDSKRON](https://github.com/Blandskron) · [blandskron.cl](https://blandskron.cl)
- **Live Static Registry & Web Explorer:** [blandskron.github.io/KronRegistry](https://blandskron.github.io/KronRegistry/) · [`.well-known/kronregistry.json`](https://blandskron.github.io/KronRegistry/.well-known/kronregistry.json) · [`llms.txt`](https://blandskron.github.io/KronRegistry/llms.txt)
- **License:** [Apache-2.0](LICENSE) (trademarks excluded per [NOTICE](NOTICE))
- **Current Phase:** **All 7 Cycles Completed (`v0.7.0`)** — Static Catalog & Schemas · Search & GitHub Pages · Dependency Resolver · Reusable Blueprints · Read-Only MCP Server & Skills · Federation & Verification · Accessible Web Portal, OpenAPI 3.1.0 Read-Only API & Advisory Release Monitor

---

## Design Principles

1. **Static-first, zero server overhead:** Canonical JSON manifests + JSON Schema Draft 2020-12 + deterministically generated static projections compatible with GitHub Pages and any CDN. No database or always-on backend is required.
2. **Agent-First discovery:** Exposes [`.well-known/kronregistry.json`](.well-known/kronregistry.json), [`llms.txt`](llms.txt), compact [`registry/v1/index.json`](registry/v1/index.json), and inverted capability/category indexes so agents can evaluate components within a minimal token budget.
3. **Open standards over reinvention:** Delegates artifact hosting to established registries (OCI/Docker Hub, npm, PyPI, GitHub Releases) instead of duplicating binary storage. See [Registry Contracts Research](docs/research/REGISTRY_CONTRACTS.md).
4. **Provider-neutral & Kron-independent:** Component manifests use reverse-DNS namespaces (e.g., `org.example/open-cache`, `cl.blandskron/kroniam`) and carry zero mandatory coupling to Kron products or to [KronForge](https://github.com/Blandskron/KronForge).
5. **Verifiable truth only:** No fabricated versions, capabilities, or compatibility claims. Under-construction components are explicitly flagged (`lifecycle: "in-development"`, `installable: false`, `latest: null`) so agents never hallucinate nonexistent installs.

---

## Initial Catalog (Cycle 1)

All six initial entries were verified directly against their official GitHub repositories and upstream package registries (Docker Hub, PyPI, npm) on `2026-12-27`.

| Component | ID | Category | Lifecycle | Latest | Installable | Primary Distribution | License | Validation |
|---|---|---|---|---|---|---|---|---|
| **KronIAM** | [`cl.blandskron/kroniam`](catalog/v1/components/cl.blandskron/kroniam/manifest.json) | `identity-access` | `stable` | `1.1.0` | Yes | OCI (`blandskron/kroniam`) | Apache-2.0 | `verified` |
| **Agnara** | [`cl.blandskron/agnara`](catalog/v1/components/cl.blandskron/agnara/manifest.json) | `backend-framework` | `stable` | `1.0.4` | Yes | PyPI (`agnara` + 6 adapters) | Apache-2.0 | `verified` |
| **KronRAG** | [`cl.blandskron/kronrag`](catalog/v1/components/cl.blandskron/kronrag/manifest.json) | `knowledge-retrieval` | `beta` | `0.2.0` | Yes | OCI (`blandskron/kronrag`) | Apache-2.0 | `verified` |
| **KronDesignSystem** | [`cl.blandskron/krondesignsystem`](catalog/v1/components/cl.blandskron/krondesignsystem/manifest.json) | `design-system` | `alpha` | `0.1.0-alpha.1` | Yes | npm (`@blandskron/design-system`) | MIT | `verified` |
| **KronLLM** | [`cl.blandskron/kronllm`](catalog/v1/components/cl.blandskron/kronllm/manifest.json) | `llm-gateway` | `in-development` | _unreleased_ | No | Git source (E0 foundation) | Apache-2.0 | `provisional` |
| **KronMCP** | [`cl.blandskron/kronmcp`](catalog/v1/components/cl.blandskron/kronmcp/manifest.json) | `mcp-gateway` | `in-development` | _unreleased_ | No | Git source (E1 in progress; requires `agnara>=1.0.4,<1.1`) | Apache-2.0 | `provisional` |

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
npm run federate -- <federation-config.json> --json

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
├── docs/                           # Architecture, Manifest Spec, Agent Guide, MCP, Federation, Governance, Operations, ADRs (0001-0010)
├── llms.txt                        # Generated Agent-First root map
├── AGENTS.md                       # Operating rules for coding agents
├── CONTRIBUTING.md                 # Contribution guidelines and review gates
├── ROADMAP.md                      # 7-cycle incremental delivery roadmap
└── SECURITY.md                     # Security policy and supply-chain boundaries
```

---

## Documentation Index

| Document | Purpose |
|---|---|
| [Architecture](docs/ARCHITECTURE.md) | Static JSON + GitHub Pages design, SOLID modules, URL contracts, and independence boundaries |
| [Manifest Specification v1](docs/MANIFEST_SPEC.md) | Normative schema reference, semantic rules, versioning rules, and extension slots |
| [Agent Guide](docs/AGENT_GUIDE.md) | Recommended workflow and guardrails for Codex, Claude Code, Gemini, and other AI agents |
| [MCP Server & Skills Guide](docs/MCP_SERVER.md) | Read-only MCP server setup, tool contracts, cross-client configs, and OWASP security checklist |
| [Federation Specification](docs/FEDERATION.md) | Multi-registry static federation, namespace fencing, and fault quarantine |
| [Governance & Trust Tiers](docs/GOVERNANCE.md) | Trust tiers (`official`, `community`, `third-party`), namespace ownership, SPDX allowlist, and deprecation |
| [Operations Runbook](docs/OPERATIONS.md) | Hosting cost envelope, read-only HTTP API caching/security headers, and release triage |
| [Cycle 7 Adoption Gate Assessment](docs/ADOPTION_GATE_ASSESSMENT.md) | Measured baseline metrics and zero-cost architectural scope for Cycle 7 |
| [Third-Party Trial Evidence](docs/THIRD_PARTY_TRIAL.md) | Reproducible end-to-end third-party submission and federation trial results |
| [KronForge Interoperability](docs/KRONFORGE_INTEGRATION.md) | Non-normative HTTP-contract integration guide preserving bidirectional independence |
| [Registry Contracts Research](docs/research/REGISTRY_CONTRACTS.md) | Comparative analysis of Docker Hub/OCI, npm, PyPI, and MCP Registry contracts |
| [Architectural Decision Records](docs/adr/README.md) | Recorded technical decisions (ADR-0001 through ADR-0010) |
| [Roadmap](ROADMAP.md) | Incremental 7-cycle plan with deliverables, tests, acceptance criteria, and DoD |
| [Contributing](CONTRIBUTING.md) | How to add or update first-party and third-party components |
| [Security](SECURITY.md) | Vulnerability reporting, trust boundaries, and manifest verification rules |
| [Changelog](CHANGELOG.md) | Versioned project history |

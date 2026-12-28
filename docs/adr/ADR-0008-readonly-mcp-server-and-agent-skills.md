# ADR-0008: Zero-Dependency Read-Only MCP Server and Portable Agent Skills

- **Status:** Accepted
- **Date:** 2026-12-27
- **Owners:** KronRegistry Maintainers

## Context

Cycle 5 requires exposing KronRegistry natively to external AI coding agents via the Model Context Protocol (MCP) and portable Agent Skills (`SKILL.md`), while preserving the zero-dependency Node.js 24 quality gate ([ADR-0003](ADR-0003-zero-dependency-node-quality-gate.md)) and zero-database static architecture ([ADR-0001](ADR-0001-static-json-github-pages-architecture.md)).

## Decision

1. **Zero-Dependency Read-Only MCP Server (`src/mcp/`, `scripts/mcp-server.mjs`):**
   - Implement newline-delimited JSON-RPC 2.0 over `stdio` directly in Node.js 24 ESM with zero external SDK dependencies.
   - Support two pluggable read-only data sources (`createLocalDataSource` for offline local checkouts and `createRemoteDataSource` for SSRF-safe HTTPS static mirrors).
   - Expose five strictly read-only, idempotent tools (`search_components`, `get_component`, `list_capabilities`, `resolve_stack`, `list_blueprints`) backed by the existing query, resolver, and blueprint engines, with JSON Schema argument validation.
   - Publish a standard MCP Registry [`server.json`](../../server.json) manifest at the repository root.
2. **Portable Agent Skills (`skills/*/SKILL.md`) + Static Conformance Gate (`src/domain/skill-validator.mjs`):**
   - Ship three self-contained skills (`discover-components`, `evaluate-stack`, `author-manifest`) conforming to the open Agent Skills specification.
   - Validate all skills inside `npm run validate -- --strict` for front matter completeness, directory parity, 500-line limits, least-privilege `allowed-tools`, and zero remote script execution patterns.

## Alternatives Considered

- **Adding `@modelcontextprotocol/sdk` via npm:** Would introduce transitive runtime dependencies and lockfile maintenance solely for 5 read-only JSON-RPC stdio tool handlers. Rejected to preserve ADR-0003.
- **Hosted remote SSE/HTTP MCP backend:** Rejected in Cycle 5 to avoid always-on server infrastructure; local stdio reading either local files or static GitHub Pages JSON achieves zero hosting cost.

## Consequences

### Positive

- External MCP clients (Claude Code, Codex, Cursor, Gemini) gain native structured tool access with zero database and zero third-party runtime dependencies.
- Non-MCP agents retain 100% parity via static HTTP JSON endpoints and portable `SKILL.md` files.

### Negative / Trade-offs

- The built-in JSON-RPC 2.0 implementation covers the MCP `tools` surface (`initialize`, `ping`, `tools/list`, `tools/call`) rather than optional stateful MCP features (sampling, roots, prompts, streamable HTTP). If remote hosted MCP transport becomes necessary under high adoption, it can be evaluated in Cycle 7.

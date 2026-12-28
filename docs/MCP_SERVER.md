# KronRegistry Read-Only MCP Server & Agent Skills Guide

KronRegistry ships a **zero-dependency, read-only Model Context Protocol (MCP) server** over `stdio` alongside portable **Agent Skills** (`skills/*/SKILL.md`) so external AI agents (Codex, Claude Code, Gemini, Cursor, and custom orchestrators) can query, compare, and resolve infrastructure stacks natively.

---

## 1. Running the MCP Server

Requires **Node.js >= 24** with zero `npm install` needed:

```bash
# Offline / local mirror mode (reads local static projections & canonical catalog)
npm run mcp

# Explicit local directory
node scripts/mcp-server.mjs --root /path/to/KronRegistry

# Remote static mirror mode (fetches read-only JSON from GitHub Pages or another HTTPS mirror)
node scripts/mcp-server.mjs --remote https://blandskron.github.io/KronRegistry/
```

The server communicates strictly via newline-delimited JSON-RPC 2.0 on `stdin`/`stdout` (diagnostics write only to `stderr`).

---

## 2. Exposed Read-Only Tools

Every tool declares `annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true }` and validates inputs against JSON Schema before execution:

| Tool | Purpose | Key Arguments |
|---|---|---|
| `search_components` | Multi-facet search over `search-index.json` | `q`, `category`, `capability`, `lifecycle`, `license`, `protocol`, `runtime`, `distribution`, `platform`, `installable`, `standalone`, `limit` |
| `get_component` | Fetch full canonical component `manifest.json` | `id` (`<namespace>/<name>`) |
| `list_capabilities` | List active (or all taxonomy) functional capability IDs | `domain`, `includeUnused` |
| `resolve_stack` | Transitive dependency, SemVer range, platform & conflict resolution | `components[]`, `includeOptional`, `strictInstallable` |
| `list_blueprints` | List blueprints or evaluate one with optional slot substitution | `blueprintId`, `includeOptional`, `strictInstallable`, `slotOverrides` |

---

## 3. Cross-Client Configuration Examples

### Claude Code / Cursor / Antigravity / Generic MCP JSON Config

```json
{
  "mcpServers": {
    "kronregistry": {
      "command": "node",
      "args": [
        "/path/to/KronRegistry/scripts/mcp-server.mjs"
      ]
    }
  }
}
```

### Remote Static Mirror Configuration (No Local Catalog Needed)

```json
{
  "mcpServers": {
    "kronregistry-remote": {
      "command": "node",
      "args": [
        "/path/to/KronRegistry/scripts/mcp-server.mjs",
        "--remote",
        "https://blandskron.github.io/KronRegistry/"
      ]
    }
  }
}
```

### Fallback for Non-MCP Agents

Agents without MCP support can consume the exact same data directly over static HTTP `GET` or local files (see [`docs/AGENT_GUIDE.md`](AGENT_GUIDE.md)):

1. `/.well-known/kronregistry.json` or `/llms.txt`
2. `/registry/v1/search-index.json`, `/registry/v1/capabilities.json`, `/registry/v1/compatibility.json`, `/registry/v1/blueprints.json`
3. `/catalog/v1/components/<namespace>/<name>/manifest.json`

---

## 4. Portable Agent Skills

Three portable skills under [`skills/`](../skills/README.md) follow the open Agent Skills format (`SKILL.md`):

- [`skills/discover-components/SKILL.md`](../skills/discover-components/SKILL.md)
- [`skills/evaluate-stack/SKILL.md`](../skills/evaluate-stack/SKILL.md)
- [`skills/author-manifest/SKILL.md`](../skills/author-manifest/SKILL.md)

---

## 5. OWASP Agentic Skills & MCP Security Checklist

| Control | Verification in KronRegistry |
|---|---|
| **Read-only tool posture** | All 5 MCP tools perform zero file writes, zero shell execution, and declare `readOnlyHint: true`, `destructiveHint: false` (`tests/mcp-server.test.mjs`). |
| **Strict input validation** | Every `tools/call` payload is validated against its JSON Schema (`-32602` on malformed input or invalid reverse-DNS IDs). |
| **SSRF / origin isolation** | `createRemoteDataSource` allows only `https://` (or loopback for tests), blocks `..` traversal, and verifies every fetch stays strictly inside the configured `baseUrl` prefix. |
| **Least-privilege skills** | `src/domain/skill-validator.mjs` enforces explicit `allowed-tools` (rejecting `*`), <= 500-line body limits, and directory-name parity. |
| **Zero remote instruction execution** | Static skill validation rejects `curl \| sh`, `wget \| bash`, `iex (irm ...)`, and dynamic remote `eval` patterns (`tests/skills-conformance.test.mjs`). |
| **Untrusted data boundary** | MCP `initialize.instructions` and all skills explicitly instruct agents to treat manifest fields and `installCommand` as untrusted data requiring user confirmation before execution. |

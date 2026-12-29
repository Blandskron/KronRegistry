# KronRegistry Resolution Conflict & Warning Codes

Load this reference on demand when diagnosing `ok: false` plans or warnings from `resolve_stack` / `list_blueprints`.

## Conflict Codes (`ok: false`)

| Code | Meaning & Remediation |
|---|---|
| `UNKNOWN_COMPONENT` | Requested or transitive component ID does not exist in the catalog. Verify spelling via `search_components`. |
| `INVALID_VERSION_RANGE` | Malformed SemVer or PEP 440 range syntax. Correct constraint (e.g. `>=1.0.4,<1.1`). |
| `VERSION_CONFLICT` | No non-yanked version satisfies all constraints simultaneously. Relax bounds or substitute provider. |
| `EXPLICIT_INCOMPATIBILITY` | Two selected components declare mutual incompatibility. Replace one component via capability search. |
| `DEPENDENCY_CYCLE` | Circular required dependency graph. Report upstream manifest error. |
| `PLATFORM_MISMATCH` | Selected container components share zero common OS/architecture platforms. Swap to a multi-arch substitute. |
| `NOT_INSTALLABLE` | Raised under `strictInstallable: true` for `in-development` / unreleased components (e.g. `kronllm`, `kronmcp`). Suggest installable alternatives. |
| `UNKNOWN_SLOT` | Blueprint `--bind` / `slotOverrides` references a non-existent slot ID. |
| `SLOT_CAPABILITY_MISSING` | Substitute component does not provide all `requiredCapabilities` of the target slot. |
| `SLOT_TYPE_MISMATCH` | Substitute component's `componentType` is not in the slot's `acceptedComponentTypes`. |

## Warning Codes (`ok: true`)

| Code | Meaning |
|---|---|
| `PRERELEASE_COMPONENT` | Component is `alpha`, `beta`, or `experimental`; pin exact versions and review changelog. |
| `UNVERIFIED_SECURITY_AUDIT` | No independent third-party security audit is recorded (`externalAudit: false`). |
| `VERSION_COMMAND_SYNTHESIZED` | Historical version resolved; `installCommand` was rewritten from latest package and `digest` is `null` (unverified for that older version). |
| `NOT_INSTALLABLE` | Emitted as warning only when `strictInstallable: false`. |

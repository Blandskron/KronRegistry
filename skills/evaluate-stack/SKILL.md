---
name: evaluate-stack
description: Evaluate multi-component stacks, reusable application blueprints, capability-slot substitutions, transitive SemVer dependencies, container platforms, and security limitations using KronRegistry before writing integration code. Use when composing two or more infrastructure components or replacing a default provider with a third-party alternative.
license: Apache-2.0
allowed-tools:
  - mcp:resolve_stack
  - mcp:list_blueprints
  - mcp:get_component
  - mcp:search_components
  - read_file
metadata:
  owner: cl.blandskron/kronregistry
  schemaVersion: "1.0.0"
  mode: read-only
---

# Evaluate Stacks and Blueprints with KronRegistry

Use this skill before integrating multiple components into a project so version conflicts, missing capabilities, platform mismatches, and unreleased dependencies are caught upfront.

## Mandatory Rules

1. **Never assume compatibility between two components without checking the resolver or compatibility matrix.**
2. **Use strict installability checks (`strictInstallable: true`) for production stacks** so `in-development` components fail early as conflicts instead of silently entering a deployment plan.
3. **Preserve provider neutrality:** Blueprint slots are capability contracts, not vendor lock-in. When the user prefers an alternate or third-party provider, evaluate slot substitution explicitly rather than forcing default bindings.
4. **Never conceal pre-release status or security caveats:** Surface every `PRERELEASE_COMPONENT`, `NOT_INSTALLABLE`, and `UNVERIFIED_SECURITY_AUDIT` warning clearly.

## Workflow: Evaluating a Blueprint

1. Call `list_blueprints` (without arguments) to discover available reference architectures and their capability slots.
2. Call `list_blueprints` with `blueprintId` (and optional `includeOptional: true` or `slotOverrides: { "<slotId>": "<componentId>@<range>" }`) to evaluate:
   - Whether every active slot's `requiredCapabilities` and `acceptedComponentTypes` are satisfied.
   - Topological `installOrder` (dependencies installed before dependents).
   - `activeWiring` edges (distinguishing `verified: true` CI-tested wiring from `verified: false` conceptual wiring).
   - Mandatory `securityPrerequisites`.

## Workflow: Resolving an Ad-Hoc Component Stack

1. Call `resolve_stack` with:
   - `components`: list of `<namespace>/<name>` or `<namespace>/<name>@<semver-range>` strings.
   - `includeOptional`: `true` if optional verified integrations (e.g., `cl.blandskron/kronrag` + `cl.blandskron/kroniam`) should be expanded automatically.
   - `strictInstallable`: `true` for deployable environments.
2. Inspect the returned resolution plan:
   - `ok`: must be `true` before proceeding; if `false`, report every item in `conflicts` (`VERSION_CONFLICT`, `EXPLICIT_INCOMPATIBILITY`, `PLATFORM_MISMATCH`, `DEPENDENCY_CYCLE`, `NOT_INSTALLABLE`).
   - `runtimeRequirements` and `runtimeServices`: verify required databases (e.g., PostgreSQL with `pgvector`), runtimes (e.g., Python `>=3.14`), and shared container platforms (`linux/amd64`, `linux/arm64`).
   - `optionalSuggestions`: present verified optional integrations to the user without auto-enabling them.

## Fallback Workflow (CLI / Static Files)

- Run `npx -y @blandskron/kronregistry resolve <id1> <id2> --strict-installable --json` or `npx -y @blandskron/kronregistry blueprint <blueprint-id> --bind <slot>=<component> --json` (or `npm run resolve` / `npm run blueprint` in a local checkout), or inspect `registry/v1/compatibility.json` and `registry/v1/blueprints.json`.

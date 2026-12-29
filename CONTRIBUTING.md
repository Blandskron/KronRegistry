# Contributing to KronRegistry

Thank you for your interest in contributing to **KronRegistry**. KronRegistry is an open-source, provider-neutral catalog: both first-party and third-party open-source infrastructure components are welcome once they meet our verification and schema standards.

## Contribution Principles

1. **English primary language:** All code, schemas, manifests, tests, and public documentation are written in English.
2. **Verifiable claims only:** Never invent versions, capabilities, dependencies, compatibility claims, or security audit status. Every manifest must link to primary verifiable evidence (official repository, releases, or upstream package registries).
3. **Provider neutrality:** Do not introduce mandatory coupling to BLANDSKRON, Kron products, or KronForge in schemas, taxonomy, or tooling.
4. **Canonical sources first:** Never hand-edit generated files (`registry/v1/*`, `.well-known/kronregistry.json`, `llms.txt`). Edit `catalog/v1/` and run `npm run build`.

---

## Adding or Updating a Component Manifest

### 1. Choose a Reverse-DNS Namespace and Component Slug

Components are uniquely identified as `<namespace>/<name>` using reverse-DNS notation (see [ADR-0002](docs/DECISIONS.md#adr-0002) and [Governance & Trust Tiers](docs/GOVERNANCE.md)):

- Example: `org.example/open-cache` or `io.github.myorg/open-cache`
- Directory path: `catalog/v1/components/org.example/open-cache/manifest.json`
- `$schema`: `../../../../../schemas/v1/component.schema.json`
- **Namespace ownership:** Reserved namespaces (`cl.blandskron`) are restricted to `official` maintainers; `io.github.<owner>` namespaces must match the `vendor.repository` GitHub owner; custom domain namespaces must match `vendor.url` host or prove ownership in the PR.

### 2. Verify Upstream Facts

Before writing a manifest, check the component's official repository and package registries:

- Exact OSI-approved SPDX license identifier (see [Governance & Trust Tiers](docs/GOVERNANCE.md)) and `LICENSE` URL.
- Exact published versions on GitHub Releases, Docker Hub/OCI, npm, or PyPI (if no release exists, set `lifecycle: "in-development"`, `latest: null`, `latestStable: null`, `installable: false`, and `validation.status: "provisional"`).
- Real runtime requirements, required/optional dependencies, verified integrations, and well-formed `sha256:` / `sha512:` digests when declared.
- Real documentation URLs (`README.md`, `llms.txt`, agent guides, OpenAPI/MCP contracts, `SKILL.md` files).
- Honest `governance.security.externalAudit` and `knownLimitations`.

### 3. Align with Taxonomy

- Check [`catalog/v1/taxonomy.json`](catalog/v1/taxonomy.json) for existing `category` and `capability` IDs.
- If a component introduces a domain capability useful across multiple providers, propose adding it to `catalog/v1/taxonomy.json` in the same PR.
- For vendor-specific experimental capabilities, prefix with `x.<namespace>.*` (produces a validation warning so reviewers can evaluate promotion to the core taxonomy).

### 4. Build Projections and Run Quality Gates

Requires Node.js >= 24 (zero `npm install` needed):

```bash
npm run build
npm run verify:submission -- catalog/v1/components/<namespace>/<name>/manifest.json --json
npm run quality
```

`npm run quality` runs `npm run validate -- --strict`, `npm test`, and `npm run smoke` (verifying all static HTTP endpoints).

### 5. Submit a Pull Request

- Use Conventional Commits (`feat(catalog): ...`, `fix(schema): ...`, `docs: ...`, `test: ...`).
- Complete every checkbox in the pull request template.
- Do not mix unrelated cycle changes in a single pull request.

---

## Adding or Updating an Application Blueprint

1. Place the blueprint at `catalog/v1/blueprints/<namespace>/<name>/blueprint.json` with `$schema: "../../../../../schemas/v1/blueprint.schema.json"` (see [Manifest & Blueprint Specification v1](docs/MANIFEST_SPEC.md#6-application-blueprint-contract-blueprintschemajson)).
2. Model functional `slots[]` around `requiredCapabilities[]` rather than vendor lock-in, bind only installable catalog components (`stable` blueprints require `stable` required bindings), and set `wiring[].verified` honestly (`true` only when CI-tested).
3. Rebuild and verify default + substituted slot resolution before opening a PR:

```bash
npm run build
npm run blueprint -- <namespace>/<name> --include-optional --json
npm run quality
```

---

## Schema and Tooling Contributions

- Breaking changes to `schemas/v1/` are prohibited once published; breaking contract revisions must introduce `schemas/v2/` with an accompanying ADR in [`docs/DECISIONS.md`](docs/DECISIONS.md).
- Keep `src/` modular, pure where possible, and free of third-party runtime dependencies ([ADR-0003](docs/DECISIONS.md#adr-0003)).
- Add unit tests (positive and negative cases) for every new validation rule or schema keyword.

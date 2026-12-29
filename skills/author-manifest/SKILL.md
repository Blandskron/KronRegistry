---
name: author-manifest
description: Author, fact-verify against upstream primary sources, and strictly validate a new or updated KronRegistry component manifest or application blueprint. Use when contributing a first-party or third-party component to KronRegistry or refreshing verification dates.
license: Apache-2.0
allowed-tools:
  - read_file
  - write_file
  - edit_file
  - run_command
metadata:
  owner: cl.blandskron/kronregistry
  schemaVersion: "1.0.0"
  mode: authoring
---

# Author and Validate a KronRegistry Manifest

Use this skill when adding or updating a canonical component manifest under `catalog/v1/components/<namespace>/<name>/manifest.json` or an application blueprint under `catalog/v1/blueprints/<namespace>/<name>/blueprint.json`.

## Non-Negotiable Verification Rules

1. **Evidence over fabrication:** Never invent versions, capabilities, dependencies, compatibility claims, or external security audits. Verify every fact directly against the upstream repository and package registries (Docker Hub/OCI, npm, PyPI, GitHub Releases) and cite primary HTTPS URLs in `governance.validation.evidence`.
2. **Honest lifecycle classification:**
   - Unreleased / under-construction projects MUST set `lifecycle: "in-development"`, `versioning.latest: null`, `versioning.latestStable: null`, `versioning.versions: []`, `distribution.installable: false`, and `governance.validation.status: "provisional"` (or `"unverified"`).
   - `lifecycle: "stable"` requires a non-null `versioning.latestStable` (`channel: "stable"`) and `distribution.installable: true`.
3. **Never hand-edit generated projections:** Edit only canonical files under `catalog/v1/` and run `npm run build`.
4. **Never bump `verifiedAt` blindly:** Re-inspect upstream primary sources before changing `governance.validation.verifiedAt`.

## Step-by-Step Procedure

1. Read `docs/MANIFEST_SPEC.md`, `docs/GOVERNANCE.md`, `catalog/v1/taxonomy.json`, and `schemas/v1/component.schema.json` (or `schemas/v1/blueprint.schema.json`).
2. Choose a collision-free reverse-DNS identifier `<namespace>/<name>` (for example `org.example/open-cache` or `io.github.myorg/my-tool`) and place the file at:
   - Component: `catalog/v1/components/<namespace>/<name>/manifest.json`
   - Blueprint: `catalog/v1/blueprints/<namespace>/<name>/blueprint.json`
3. Set `$schema` to `"../../../../../schemas/v1/component.schema.json"` (or `"../../../../../schemas/v1/blueprint.schema.json"` for blueprints).
4. Map `category` and `capabilities[].id` (or blueprint slot capabilities) to existing IDs in `catalog/v1/taxonomy.json` (or propose a reusable capability addition in `taxonomy.json`; vendor-specific extensions use `x.<namespace>.*`).
5. Ensure all external links use `https://`, `governance.license` uses an approved OSI SPDX expression (`docs/GOVERNANCE.md`), namespace ownership matches repository/domain rules, and `governance.security.externalAudit` accurately reflects whether an independent third-party audit exists.
6. Regenerate projections and execute the full local quality gate:
   - `npm run build`
   - `npm run verify:submission -- <manifest-path> --json` (for component manifests) or `npm run blueprint -- <namespace>/<name> --include-optional --json` (for blueprints)
   - `npm run quality` (runs `validate --strict`, `npm test`, and `npm run smoke`)
7. Confirm zero errors, zero warnings, and zero unintended diffs outside the target file and generated projections.

import { evaluateBlueprint } from '../application/blueprint-resolver.mjs';
import { resolveByCapabilities } from '../application/capability-solver.mjs';
import { projectComponentView, VALID_COMPONENT_VIEWS } from '../application/component-view.mjs';
import { generateLockfile } from '../application/lockfile.mjs';
import { querySearchIndex } from '../application/query-engine.mjs';
import { parseComponentRequest, resolveComponentStack } from '../application/resolver.mjs';
import { validateJsonSchema } from '../schema/validator.mjs';

function makeAnnotations(openWorld) {
  return {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: Boolean(openWorld),
  };
}

function extractSeedComponentIds(rawSpecs) {
  const ids = [];
  for (const spec of rawSpecs ?? []) {
    try {
      ids.push(parseComponentRequest(spec).id);
    } catch {
      // Let resolveComponentStack report malformed requests cleanly
    }
  }
  return ids;
}

export function createMcpToolDefinitions(dataSource) {
  const annotations = makeAnnotations(dataSource.openWorld);

  return [
    {
      name: 'search_components',
      description:
        'Search and filter KronRegistry infrastructure components by text query, capabilities, category, lifecycle, license, protocol, runtime, distribution type, platform, and installability. Read-only.',
      annotations,
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          q: { type: 'string', description: 'Free-text search terms.' },
          category: { type: 'string', description: 'Category slug (e.g., identity-access, knowledge-retrieval).' },
          capability: {
            oneOf: [
              { type: 'string', minLength: 1 },
              { type: 'array', items: { type: 'string', minLength: 1 } },
            ],
            description: 'Required capability ID(s) with AND semantics.',
          },
          lifecycle: {
            enum: ['in-development', 'experimental', 'alpha', 'beta', 'stable', 'deprecated', 'archived'],
          },
          license: { type: 'string', description: 'SPDX license filter (e.g., Apache-2.0, MIT).' },
          protocol: { type: 'string', description: 'Protocol filter (e.g., oidc, mcp, rest).' },
          runtime: { type: 'string', description: 'Runtime filter (e.g., docker, python, browser).' },
          distribution: { type: 'string', description: 'Distribution type (e.g., oci, pypi, npm, git-source).' },
          platform: { type: 'string', description: 'Platform filter (e.g., linux/arm64).' },
          tag: { type: 'string', description: 'Tag filter (e.g., rag, oidc, cncf).' },
          standard: { type: 'string', description: 'Standard filter (e.g., OpenAPI, OCI).' },
          componentType: {
            enum: ['service', 'library', 'framework', 'cli', 'gateway', 'runtime', 'protocol-adapter', 'sdk'],
          },
          namespace: { type: 'string', description: 'Reverse-DNS namespace filter.' },
          installable: { type: 'boolean', description: 'Filter by whether a published release is installable.' },
          standalone: { type: 'boolean', description: 'Filter by standalone operation.' },
          ecosystemIndependent: { type: 'boolean', description: 'Filter by ecosystem independence.' },
          externalAudit: { type: 'boolean', description: 'Filter by verified external security audit.' },
          hasDigest: { type: 'boolean', description: 'Filter by presence of verified cryptographic digest.' },
          limit: { type: 'integer', minimum: 1, maximum: 100 },
        },
      },
      outputSchema: {
        type: 'object',
        required: ['schemaVersion', 'total', 'returned', 'query', 'matches'],
        properties: {
          schemaVersion: { type: 'string' },
          total: { type: 'integer' },
          returned: { type: 'integer' },
          query: { type: 'object' },
          matches: { type: 'array', items: { type: 'object' } },
        },
      },
      async execute(args) {
        const searchIndex = await dataSource.getSearchIndex();
        return querySearchIndex(searchIndex, args);
      },
    },
    {
      name: 'get_component',
      description:
        'Retrieve a KronRegistry component manifest by reverse-DNS ID (e.g., cl.blandskron/kroniam). Supports progressive views ("compact", "install", "security", or "full" default) to minimize token consumption. Read-only.',
      annotations,
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        required: ['id'],
        properties: {
          id: {
            type: 'string',
            pattern: '^[a-z0-9]+(?:-[a-z0-9]+)*(?:\\.[a-z0-9]+(?:-[a-z0-9]+)*)+/[a-z0-9]+(?:-[a-z0-9]+)*$',
            description: 'Reverse-DNS component identifier (<namespace>/<name>).',
          },
          view: {
            enum: [...VALID_COMPONENT_VIEWS],
            description:
              'Progressive projection view: "compact" (overview), "install" (pinned coordinates, digest & security notice), "security" (audit, license & provenance), or "full" (complete canonical manifest, default).',
          },
        },
      },
      outputSchema: {
        type: 'object',
        required: ['id'],
        properties: {
          id: { type: 'string' },
          lifecycle: { type: 'string' },
        },
      },
      async execute(args) {
        const manifest = await dataSource.getComponentManifest(args.id);
        if (!manifest) {
          return {
            isError: true,
            payload: { error: `Component "${args.id}" not found in KronRegistry.` },
          };
        }
        return projectComponentView(manifest, args.view ?? 'full');
      },
    },
    {
      name: 'list_capabilities',
      description:
        'List controlled functional capability identifiers and registered providers from KronRegistry, optionally filtered by category domain or compact view. Read-only.',
      annotations,
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          domain: {
            type: 'string',
            minLength: 1,
            description: 'Optional category domain slug (e.g., identity-access, knowledge-retrieval).',
          },
          includeUnused: {
            type: 'boolean',
            description: 'Include taxonomy capabilities that currently have zero registered providers.',
          },
          view: {
            enum: ['full', 'compact'],
            description: 'Use "compact" to return concise capability summaries and provider IDs.',
          },
        },
      },
      outputSchema: {
        type: 'object',
        required: ['schemaVersion', 'taxonomyVersion', 'count', 'capabilities'],
        properties: {
          schemaVersion: { type: 'string' },
          taxonomyVersion: { type: 'string' },
          count: { type: 'integer' },
          capabilities: { type: 'array', items: { type: 'object' } },
        },
      },
      async execute(args) {
        const capIndex = await dataSource.getCapabilitiesIndex();
        let items = capIndex.capabilities ?? [];

        if (args.includeUnused === true) {
          const taxonomy = await dataSource.getTaxonomy();
          const activeById = new Map(items.map((entry) => [entry.id, entry]));
          items = (taxonomy.capabilities ?? []).map((def) => {
            const active = activeById.get(def.id);
            return (
              active ?? {
                id: def.id,
                domain: def.domain,
                title: def.title,
                description: def.description,
                components: [],
              }
            );
          });
        }

        if (args.domain) {
          const wanted = args.domain.toLowerCase();
          items = items.filter((item) => item.domain.toLowerCase() === wanted);
        }

        if (args.view === 'compact') {
          items = items.map((item) => ({
            id: item.id,
            domain: item.domain,
            title: item.title,
            componentCount: (item.components ?? []).length,
            installableCount: (item.components ?? []).filter((c) => c.installable).length,
            components: (item.components ?? []).map((c) => c.id),
          }));
        }

        return {
          schemaVersion: capIndex.schemaVersion,
          taxonomyVersion: capIndex.taxonomyVersion,
          count: items.length,
          capabilities: items,
        };
      },
    },
    {
      name: 'resolve_stack',
      description:
        'Resolve transitive component dependencies, SemVer version constraints, optional integrations, shared runtime services, container platform intersections, and conflict diagnostics for a set of components. Read-only.',
      annotations,
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        required: ['components'],
        properties: {
          components: {
            type: 'array',
            minItems: 1,
            items: { type: 'string', minLength: 1 },
            description: 'Component IDs with optional @<semver-range> constraints.',
          },
          includeOptional: {
            type: 'boolean',
            description: 'Expand optional component dependencies.',
          },
          strictInstallable: {
            type: 'boolean',
            description: 'Treat non-installable/in-development components as hard conflicts.',
          },
          includeLockfile: {
            type: 'boolean',
            description: 'Include a deterministic PURL/SHA-256 composition lockfile in the result.',
          },
        },
      },
      outputSchema: {
        type: 'object',
        required: ['schemaVersion', 'ok', 'installOrder', 'conflicts', 'warnings'],
        properties: {
          schemaVersion: { type: 'string' },
          ok: { type: 'boolean' },
          installOrder: { type: 'array', items: { type: 'object' } },
          lockfile: { type: 'object' },
          conflicts: { type: 'array', items: { type: 'object' } },
          warnings: { type: 'array', items: { type: 'object' } },
        },
      },
      async execute(args) {
        const includeOptional = args.includeOptional === true;
        const manifestRecords =
          typeof dataSource.getManifestRecordsForIds === 'function'
            ? await dataSource.getManifestRecordsForIds(
                extractSeedComponentIds(args.components),
                { includeOptional },
              )
            : await dataSource.getAllManifestRecords();

        const plan = resolveComponentStack(manifestRecords, args.components, {
          includeOptional,
          strictInstallable: args.strictInstallable === true,
        });
        if (args.includeLockfile === true) {
          return {
            ...plan,
            lockfile: generateLockfile(plan, manifestRecords, { kind: 'stack' }),
          };
        }
        return plan;
      },
    },
    {
      name: 'list_blueprints',
      description:
        'List reusable capability-slot application blueprints, or evaluate a specific blueprint with optional slot overrides (for substituting a third-party component into any slot). Read-only.',
      annotations,
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          blueprintId: {
            type: 'string',
            pattern: '^[a-z0-9]+(?:-[a-z0-9]+)*(?:\\.[a-z0-9]+(?:-[a-z0-9]+)*)+/[a-z0-9]+(?:-[a-z0-9]+)*$',
            description: 'Optional blueprint ID to evaluate in full detail.',
          },
          includeOptional: {
            type: 'boolean',
            description: 'Include optional slots when evaluating a blueprint.',
          },
          strictInstallable: {
            type: 'boolean',
            description: 'Enforce installable bindings (defaults to true).',
          },
          strictWiring: {
            type: 'boolean',
            description: 'Treat wiring protocol mismatches as conflicts instead of warnings.',
          },
          includeLockfile: {
            type: 'boolean',
            description: 'Include a deterministic PURL/SHA-256 composition lockfile in evaluation output.',
          },
          slotOverrides: {
            type: 'object',
            additionalProperties: { type: 'string', minLength: 1 },
            description: 'Map of slotId -> componentId[@semver-range] overrides.',
          },
        },
      },
      outputSchema: {
        type: 'object',
        properties: {
          schemaVersion: { type: 'string' },
          blueprintCount: { type: 'integer' },
          blueprints: { type: 'array', items: { type: 'object' } },
          ok: { type: 'boolean' },
          blueprintId: { type: 'string' },
          slotBindings: { type: 'array', items: { type: 'object' } },
          lockfile: { type: 'object' },
        },
      },
      async execute(args) {
        if (!args.blueprintId) {
          return dataSource.getBlueprintsIndex();
        }

        const slotOverrides = args.slotOverrides ?? {};
        const includeOptional = args.includeOptional === true;

        const bpRecord =
          typeof dataSource.getBlueprintRecord === 'function'
            ? await dataSource.getBlueprintRecord(args.blueprintId)
            : (await dataSource.getAllBlueprintRecords()).find(
                (entry) => entry.blueprint.id === args.blueprintId,
              );

        if (!bpRecord) {
          return {
            isError: true,
            payload: { error: `Blueprint "${args.blueprintId}" not found in KronRegistry.` },
          };
        }

        const seedIds = [];
        for (const slot of bpRecord.blueprint.slots ?? []) {
          const hasOverride = Object.hasOwn(slotOverrides, slot.id);
          if (!slot.required && !includeOptional && !hasOverride) continue;
          if (hasOverride) {
            seedIds.push(...extractSeedComponentIds([slotOverrides[slot.id]]));
          } else if (slot.defaultBinding?.componentId) {
            seedIds.push(slot.defaultBinding.componentId);
          }
        }

        const manifestRecords =
          typeof dataSource.getManifestRecordsForIds === 'function'
            ? await dataSource.getManifestRecordsForIds(seedIds, { includeOptional: false })
            : await dataSource.getAllManifestRecords();

        return evaluateBlueprint(bpRecord, manifestRecords, {
          includeOptional,
          strictInstallable: args.strictInstallable !== false,
          strictWiring: args.strictWiring === true,
          includeLockfile: args.includeLockfile === true,
          slotOverrides,
        });
      },
    },
    {
      name: 'resolve_capabilities',
      description:
        'Synthesize a verified, provider-neutral component stack and reproducible PURL/SHA-256 lockfile directly from functional capability requirements and technical constraints. Read-only.',
      annotations,
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        required: ['capabilities'],
        properties: {
          capabilities: {
            type: 'array',
            minItems: 1,
            items: { type: 'string', minLength: 1 },
            description: 'Required functional capability IDs (e.g., ["identity.oidc.provider", "rag.retrieval.hybrid"]).',
          },
          license: { type: 'string', description: 'SPDX license constraint (e.g., Apache-2.0).' },
          platform: { type: 'string', description: 'Target platform constraint (e.g., linux/arm64).' },
          protocol: { type: 'string', description: 'Required protocol filter.' },
          runtime: { type: 'string', description: 'Required runtime filter.' },
          installable: { type: 'boolean', description: 'Require installable releases (defaults to true).' },
          hasDigest: { type: 'boolean', description: 'Require verified cryptographic artifact digest.' },
          externalAudit: { type: 'boolean', description: 'Require verified independent external security audit.' },
          maxMemoryMb: { type: 'integer', minimum: 1, description: 'Maximum recommended memory in MB.' },
          includeLockfile: { type: 'boolean', description: 'Include deterministic PURL/SHA-256 lockfile (defaults to true).' },
        },
      },
      outputSchema: {
        type: 'object',
        required: ['schemaVersion', 'ok', 'requiredCapabilities', 'slotPlan', 'resolution', 'conflicts'],
        properties: {
          schemaVersion: { type: 'string' },
          ok: { type: 'boolean' },
          requiredCapabilities: { type: 'array', items: { type: 'string' } },
          slotPlan: { type: 'array', items: { type: 'object' } },
          resolution: { type: 'object' },
          lockfile: { type: 'object' },
          conflicts: { type: 'array', items: { type: 'object' } },
        },
      },
      async execute(args) {
        const searchIndex = await dataSource.getSearchIndex();
        const candidateIds = new Set();
        for (const capId of args.capabilities) {
          const hits = querySearchIndex(searchIndex, {
            capability: capId,
            installable: args.installable !== false,
            ...(args.license ? { license: args.license } : {}),
            ...(args.platform ? { platform: args.platform } : {}),
            ...(args.protocol ? { protocol: args.protocol } : {}),
            ...(args.runtime ? { runtime: args.runtime } : {}),
            ...(typeof args.hasDigest === 'boolean' ? { hasDigest: args.hasDigest } : {}),
            ...(typeof args.externalAudit === 'boolean' ? { externalAudit: args.externalAudit } : {}),
          }).matches;
          for (const m of hits.slice(0, 5)) candidateIds.add(m.id);
        }

        const manifestRecords =
          typeof dataSource.getManifestRecordsForIds === 'function'
            ? await dataSource.getManifestRecordsForIds([...candidateIds], { includeOptional: false })
            : await dataSource.getAllManifestRecords();

        return resolveByCapabilities(manifestRecords, searchIndex, args.capabilities, {
          installable: args.installable !== false,
          strictInstallable: args.installable !== false,
          license: args.license,
          platform: args.platform,
          protocol: args.protocol,
          runtime: args.runtime,
          hasDigest: args.hasDigest,
          externalAudit: args.externalAudit,
          maxMemoryMb: args.maxMemoryMb,
          includeLockfile: args.includeLockfile !== false,
        });
      },
    },
  ];
}

export function validateToolArguments(tool, args) {
  const safeArgs = args === undefined ? {} : args;
  if (safeArgs === null || typeof safeArgs !== 'object' || Array.isArray(safeArgs)) {
    return ['arguments must be a JSON object'];
  }
  return validateJsonSchema(safeArgs, tool.inputSchema);
}

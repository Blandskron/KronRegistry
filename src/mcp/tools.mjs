import { evaluateBlueprint } from '../application/blueprint-resolver.mjs';
import { querySearchIndex } from '../application/query-engine.mjs';
import { resolveComponentStack } from '../application/resolver.mjs';
import { validateJsonSchema } from '../schema/validator.mjs';

function makeAnnotations(openWorld) {
  return {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: Boolean(openWorld),
  };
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
          installable: { type: 'boolean', description: 'Filter by whether a published release is installable.' },
          standalone: { type: 'boolean', description: 'Filter by standalone operation.' },
          ecosystemIndependent: { type: 'boolean', description: 'Filter by ecosystem independence.' },
          limit: { type: 'integer', minimum: 1, maximum: 100 },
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
        'Retrieve the full canonical KronRegistry manifest for a single component by reverse-DNS ID (e.g., cl.blandskron/kroniam), including versions, requirements, dependencies, distribution commands, API contracts, skills, and security limitations. Read-only.',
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
        return manifest;
      },
    },
    {
      name: 'list_capabilities',
      description:
        'List controlled functional capability identifiers and registered providers from KronRegistry, optionally filtered by category domain. Read-only.',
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
        },
      },
      async execute(args) {
        const manifestRecords = await dataSource.getAllManifestRecords();
        return resolveComponentStack(manifestRecords, args.components, {
          includeOptional: args.includeOptional === true,
          strictInstallable: args.strictInstallable === true,
        });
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
          slotOverrides: {
            type: 'object',
            additionalProperties: { type: 'string', minLength: 1 },
            description: 'Map of slotId -> componentId[@semver-range] overrides.',
          },
        },
      },
      async execute(args) {
        if (!args.blueprintId) {
          return dataSource.getBlueprintsIndex();
        }
        const [manifestRecords, blueprintRecords] = await Promise.all([
          dataSource.getAllManifestRecords(),
          dataSource.getAllBlueprintRecords(),
        ]);
        const bpRecord = blueprintRecords.find((entry) => entry.blueprint.id === args.blueprintId);
        if (!bpRecord) {
          return {
            isError: true,
            payload: { error: `Blueprint "${args.blueprintId}" not found in KronRegistry.` },
          };
        }
        return evaluateBlueprint(bpRecord, manifestRecords, {
          includeOptional: args.includeOptional === true,
          strictInstallable: args.strictInstallable !== false,
          slotOverrides: args.slotOverrides ?? {},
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

import type http from 'node:http';
import type stream from 'node:stream';

export interface RegistryMetadata {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly baseUrl: string;
  readonly repository: string;
  readonly maintainer: string;
  readonly schemaVersion: string;
}

export interface SearchQuery {
  q?: string;
  category?: string | string[];
  capability?: string | string[];
  lifecycle?: string | string[];
  license?: string | string[];
  protocol?: string | string[];
  runtime?: string | string[];
  distribution?: string | string[];
  platform?: string | string[];
  validationStatus?: string | string[];
  installable?: boolean;
  standalone?: boolean;
  ecosystemIndependent?: boolean;
  limit?: number;
}

export interface SearchMatch {
  id: string;
  displayName: string;
  summary: string;
  category: string;
  lifecycle: string;
  license: string;
  installable: boolean;
  latest: string | null;
  latestStable: string | null;
  capabilities: string[];
  manifestPath: string;
  manifestUrl: string;
  score: number;
}

export interface SearchResult {
  total: number;
  matches: SearchMatch[];
  facets: Record<string, Array<{ value: string; count: number }>>;
}

export interface StackResolverOptions {
  rootDir?: string;
  includeOptional?: boolean;
  strictInstallable?: boolean;
}

export interface BlueprintEvaluationOptions extends StackResolverOptions {
  slotOverrides?: Record<string, string>;
}

export interface ResolutionPlan {
  schemaVersion: string;
  ok: boolean;
  requested: Array<{ id: string; constraint: string | null }>;
  installOrder: Array<{
    id: string;
    displayName: string;
    resolvedVersion: string | null;
    lifecycle: string;
    installable: boolean;
    primaryDistribution: string;
  }>;
  conflicts: Array<{ code: string; message: string; components?: string[] }>;
  warnings: Array<{ code: string; message: string; components?: string[] }>;
  optionalSuggestions: Array<Record<string, unknown>>;
  runtimeServices: Array<{ name: string; required: boolean; purpose?: string }>;
  platformCompatibility: {
    commonContainerPlatforms: string[];
    perComponent: Record<string, string[]>;
  };
}

export interface BlueprintEvaluationResult {
  ok: boolean;
  blueprintId: string;
  slotBindings: Array<{
    slotId: string;
    componentId: string;
    source: 'default' | 'override';
    satisfied: boolean;
  }>;
  conflicts: Array<{ code: string; message: string; components?: string[] }>;
  warnings: Array<{ code: string; message: string; components?: string[] }>;
  resolution: ResolutionPlan;
}

export interface RootDirOption {
  rootDir?: string;
}

export const PACKAGE_ROOT: string;
export const REGISTRY_METADATA: RegistryMetadata;

export function createRegistryPaths(rootDir: string): Readonly<Record<string, string>>;
export function tokenizeText(text: string): string[];
export function querySearchIndex(searchIndex: Record<string, unknown>, query?: SearchQuery): SearchResult;
export function searchRegistry(rootDir: string, query?: SearchQuery): Promise<SearchResult>;
export function searchCatalog(query?: SearchQuery, options?: RootDirOption): Promise<SearchResult>;

export function listComponents(options?: RootDirOption): Promise<Record<string, unknown>>;
export function getComponent(componentId: string, options?: RootDirOption): Promise<Record<string, unknown> | null>;
export function listCapabilities(options?: RootDirOption): Promise<Record<string, unknown>>;
export function listBlueprints(options?: RootDirOption): Promise<Record<string, unknown>>;

export function parseComponentRequest(raw: string): { id: string; constraint: string | null };
export function resolveComponentStack(
  manifestRecords: Array<Record<string, unknown>>,
  requests: string[],
  options?: Omit<StackResolverOptions, 'rootDir'>,
): ResolutionPlan;
export function resolveRegistryStack(
  rootDir: string,
  requests: string[],
  options?: Omit<StackResolverOptions, 'rootDir'>,
): Promise<ResolutionPlan>;
export function resolveStack(requests: string[], options?: StackResolverOptions): Promise<ResolutionPlan>;

export function evaluateBlueprint(
  blueprintRecord: Record<string, unknown>,
  manifestRecords: Array<Record<string, unknown>>,
  options?: Omit<BlueprintEvaluationOptions, 'rootDir'>,
): BlueprintEvaluationResult;
export function resolveRegistryBlueprint(
  rootDir: string,
  blueprintId: string,
  options?: Omit<BlueprintEvaluationOptions, 'rootDir'>,
): Promise<BlueprintEvaluationResult>;
export function resolveBlueprint(
  blueprintId: string,
  options?: BlueprintEvaluationOptions,
): Promise<BlueprintEvaluationResult>;

export function loadCanonicalCatalog(rootDir: string): Promise<Record<string, unknown>>;
export function buildRegistryProjections(
  rootDir: string,
  options?: { write?: boolean },
): Promise<Record<string, unknown>>;
export function validateRegistry(
  rootDir: string,
  options?: { checkParity?: boolean; referenceDate?: Date },
): Promise<{
  ok: boolean;
  errors: string[];
  warnings: string[];
  stats: Record<string, number>;
}>;
export function loadFederatedCatalog(
  rootDir: string,
  federationConfig: Record<string, unknown>,
  options?: { baseDir?: string; fetch?: typeof fetch },
): Promise<Record<string, unknown>>;
export function auditCatalogFreshness(
  rootDir: string,
  options?: { referenceDate?: Date; checkUrls?: boolean; fetch?: typeof fetch },
): Promise<Record<string, unknown>>;
export function checkUpstreamReleases(
  rootDir: string,
  options?: { fetch?: typeof fetch; githubToken?: string | null },
): Promise<Record<string, unknown>>;

export function createLocalDataSource(rootDir: string): Record<string, unknown>;
export function createRemoteDataSource(baseUrl: string, options?: { fetch?: typeof fetch }): Record<string, unknown>;
export function createMcpServer(options: {
  dataSource: Record<string, unknown>;
  serverInfo?: { name?: string; version?: string };
}): {
  serverInfo: { name: string; version: string };
  tools: Array<Record<string, unknown>>;
  handleMessage(message: Record<string, unknown>): Promise<Record<string, unknown> | null>;
  handleRawLine(line: string): Promise<Record<string, unknown> | null>;
};
export function attachStdioTransport(
  mcpServer: ReturnType<typeof createMcpServer>,
  input?: stream.Readable,
  output?: stream.Writable,
): { close(): void; whenDrained(): Promise<void> };

export function createKronRegistryHttpServer(rootDir?: string): Promise<http.Server>;

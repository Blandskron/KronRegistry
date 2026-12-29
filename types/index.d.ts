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

export interface OfficialNamespaceRule {
  readonly allowedRepoOwners: readonly string[];
  readonly expectedDomain: string;
}

export interface RegistryPolicy {
  readonly officialNamespaces: ReadonlyMap<string, OfficialNamespaceRule>;
  readonly canonicalBaseUrl: string;
}

export type ComponentView = 'full' | 'compact' | 'install' | 'security';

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
  tag?: string | string[];
  standard?: string | string[];
  componentType?: string | string[];
  namespace?: string | string[];
  installable?: boolean;
  standalone?: boolean;
  ecosystemIndependent?: boolean;
  externalAudit?: boolean;
  hasDigest?: boolean;
  limit?: number;
}

export interface EvidenceBreakdown {
  installable: number;
  lifecycle: number;
  provenanceDigest: number;
  externalAudit: number;
  evidenceBreadth: number;
  securityTransparency: number;
  apiContract: number;
  verificationStatus: number;
  platformBreadth: number;
}

export interface SearchMatch {
  id: string;
  displayName: string;
  summary: string;
  category: string;
  componentType: string;
  lifecycle: string;
  installable: boolean;
  standalone: boolean;
  ecosystemIndependent: boolean;
  latest: string | null;
  latestStable: string | null;
  license: string;
  validationStatus: string;
  capabilities: string[];
  protocols: string[];
  runtimes: string[];
  distributionTypes: string[];
  manifestPath: string;
  manifestUrl: string;
  evidenceScore: number;
  evidenceBreakdown: EvidenceBreakdown;
  score?: number;
  matchReasons?: string[];
}

export interface SearchResult {
  schemaVersion: string;
  total: number;
  returned: number;
  query: {
    q: string | null;
    category: string[];
    capability: string[];
    lifecycle: string[];
    license: string[];
    protocol: string[];
    runtime: string[];
    distribution: string[];
    platform: string[];
    validationStatus: string[];
    tag: string[];
    standard: string[];
    componentType: string[];
    namespace: string[];
    installable: boolean | null;
    standalone: boolean | null;
    ecosystemIndependent: boolean | null;
    externalAudit: boolean | null;
    hasDigest: boolean | null;
  };
  matches: SearchMatch[];
}

export interface StackResolverOptions {
  rootDir?: string;
  includeOptional?: boolean;
  strictInstallable?: boolean;
}

export interface BlueprintEvaluationOptions extends StackResolverOptions {
  slotOverrides?: Record<string, string>;
  strictWiring?: boolean;
  includeLockfile?: boolean;
}

export interface CompositionLockfile {
  schemaVersion: string;
  lockfileVersion: string;
  source: {
    kind: 'stack' | 'blueprint' | 'capabilities';
    blueprintId: string | null;
    blueprintVersion: string | null;
  };
  integrity: string;
  commonContainerPlatforms: string[];
  components: Array<{
    id: string;
    version: string | null;
    lifecycle: string;
    installable: boolean;
    license: string | null;
    registryType: string | null;
    identifier: string | null;
    purl: string | null;
    digest: string | null;
    digestStatus: 'verified' | 'unknown' | 'unverified-for-resolved-version';
    installCommand: string | null;
    verifiedAt: string | null;
  }>;
}

export interface ResolutionPlan {
  schemaVersion: string;
  ok: boolean;
  requested: Array<{ id: string; constraint: string | null }>;
  options: {
    includeOptional: boolean;
    strictInstallable: boolean;
  };
  installOrder: Array<{
    id: string;
    displayName: string;
    resolvedVersion: string | null;
    lifecycle: string;
    installable: boolean;
    reason: 'requested' | 'required-dependency' | 'optional-dependency';
    requiredBy: string[];
    satisfiedConstraints: string[];
    primaryDistribution: string;
    installCommand: string | null;
    digest: string | null;
    manifestPath: string;
  }>;
  optionalSuggestions: Array<{
    from: string;
    componentId: string;
    versionRange: string | null;
    purpose: string;
    verified: boolean;
  }>;
  runtimeRequirements: Array<{
    name: string;
    requiredBy: string[];
    constraints: string[];
    required: boolean;
  }>;
  runtimeServices: Array<{
    name: string;
    required: boolean;
    usedBy: string[];
    constraints: string[];
    purposes: string[];
  }>;
  platformCompatibility: {
    commonContainerPlatforms: string[];
    allPlatforms: string[];
    compatible: boolean;
  };
  conflicts: Array<{ code: string; message: string; components: string[] }>;
  warnings: Array<{ code: string; message: string; components: string[] }>;
}

export interface BlueprintEvaluationResult {
  schemaVersion: string;
  ok: boolean;
  blueprintId: string;
  displayName: string;
  version: string;
  maturity: string;
  options: {
    includeOptional: boolean;
    strictInstallable: boolean;
    slotOverrides: Record<string, string>;
  };
  slotBindings: Array<{
    slotId: string;
    title: string;
    required: boolean;
    source: 'default' | 'override';
    componentId: string;
    constraint: string | null;
    requiredCapabilities: string[];
    satisfied: boolean;
    missingCapabilities: string[];
  }>;
  activeWiring: Array<{
    fromSlot: string;
    toSlot: string;
    protocol: string;
    description: string;
    verified: boolean;
  }>;
  securityPrerequisites: string[];
  resolution: ResolutionPlan;
  conflicts: Array<{ code: string; message: string; components: string[] }>;
  warnings: Array<{ code: string; message: string; components: string[] }>;
}

export interface RootDirOption {
  rootDir?: string;
}

export interface GetComponentOptions extends RootDirOption {
  view?: ComponentView;
}

export const PACKAGE_ROOT: string;
export const REGISTRY_METADATA: RegistryMetadata;
export const DEFAULT_REGISTRY_POLICY: RegistryPolicy;
export const SHARDING_AUTO_THRESHOLD: number;

export function buildStaticShards(
  manifestRecords: Array<Record<string, unknown>>,
  taxonomy: Record<string, unknown>,
  options?: { outDir?: string; write?: boolean; pageSize?: number; metadata?: RegistryMetadata },
): Promise<Record<string, unknown>>;
export function queryStaticShards(
  shardsDir: string,
  query?: Record<string, unknown>,
): Promise<{ shardsRead: number; total: number; results: Array<Record<string, unknown>> }>;
export function runConformanceSuite(
  schemaRootDir: string,
  target: { rootDir?: string; url?: string },
  options?: { fetch?: typeof fetch; timeoutMs?: number; publicKeyPem?: string },
): Promise<{
  schemaVersion: string;
  specVersion: string;
  mode: 'local' | 'remote';
  target: string;
  passed: boolean;
  conformanceLevel: 'full' | 'security' | 'core' | 'non-conformant';
  summary: { total: number; passed: number; failed: number };
  checks: Array<{ id: string; tier: string; passed: boolean; message: string }>;
}>;
export function scaffoldManifestFromGitHub(
  repoInput: string,
  options?: {
    fetch?: typeof fetch;
    timeoutMs?: number;
    githubToken?: string | null;
    verifiedAt?: string;
    category?: string;
    namespace?: string;
    componentType?: string;
  },
): Promise<{
  suggestedPath: string;
  licenseDetected: string | null;
  licenseApproved: boolean;
  todos: string[];
  manifest: Record<string, unknown>;
}>;

export function createRegistryPaths(rootDir: string): Readonly<Record<string, string>>;
export function projectComponentView(
  manifest: Record<string, unknown>,
  view?: ComponentView,
): Record<string, unknown>;
export function tokenizeText(text: string): string[];
export function stemToken(token: string): string;
export function computeDocumentEvidenceScore(doc: Record<string, unknown>): {
  total: number;
  breakdown: EvidenceBreakdown;
};
export function querySearchIndex(searchIndex: Record<string, unknown>, query?: SearchQuery): SearchResult;
export function searchRegistry(rootDir: string, query?: SearchQuery): Promise<SearchResult>;
export function searchCatalog(query?: SearchQuery, options?: RootDirOption): Promise<SearchResult>;

export function listComponents(options?: RootDirOption): Promise<Record<string, unknown>>;
export function getComponent(
  componentId: string,
  options?: GetComponentOptions,
): Promise<Record<string, unknown> | null>;
export function listCapabilities(options?: RootDirOption): Promise<Record<string, unknown>>;
export function listBlueprints(options?: RootDirOption): Promise<Record<string, unknown>>;
export function getKnowledgeGraph(options?: RootDirOption): Promise<Record<string, unknown>>;
export function buildPackageUrl(pkg: Record<string, unknown>, resolvedVersion?: string | null): string | null;
export function generateKnowledgeGraphProjection(
  manifestRecords: Array<Record<string, unknown>>,
  blueprintRecords: Array<Record<string, unknown>>,
  metadata?: RegistryMetadata,
): Record<string, unknown>;
export function generateLockfile(
  resolutionPlan: ResolutionPlan,
  manifestRecords: Array<Record<string, unknown>>,
  sourceMeta?: { kind?: 'stack' | 'blueprint' | 'capabilities'; blueprintId?: string | null; blueprintVersion?: string | null },
): CompositionLockfile;
export function resolveByCapabilities(
  manifestRecords: Array<Record<string, unknown>>,
  searchIndex: Record<string, unknown>,
  requiredCapabilities: string[],
  options?: Record<string, unknown>,
): Record<string, unknown>;
export function resolveRegistryCapabilities(
  rootDir: string,
  requiredCapabilities: string[],
  options?: Record<string, unknown>,
): Promise<Record<string, unknown>>;
export function resolveCapabilities(
  requiredCapabilities: string[],
  options?: Record<string, unknown>,
): Promise<Record<string, unknown>>;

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
  options?: { write?: boolean; metadata?: RegistryMetadata },
): Promise<Record<string, unknown>>;
export function validateRegistry(
  rootDir: string,
  options?: {
    checkParity?: boolean;
    referenceDate?: Date;
    metadata?: RegistryMetadata;
    registryPolicy?: RegistryPolicy;
  },
): Promise<{
  ok: boolean;
  errors: string[];
  warnings: string[];
  stats: Record<string, number>;
}>;
export function loadFederatedCatalog(
  rootDir: string,
  federationConfig: Record<string, unknown>,
  options?: {
    baseDir?: string;
    fetch?: typeof fetch;
    registryPolicy?: RegistryPolicy;
    referenceDate?: Date;
    timeoutMs?: number;
    maxManifestBytes?: number;
    maxIndexBytes?: number;
    concurrency?: number;
    cache?: Map<string, unknown>;
  },
): Promise<Record<string, unknown>>;
export function mirrorFederatedCatalog(
  rootDir: string,
  federationConfig: Record<string, unknown>,
  outDir: string,
  options?: Record<string, unknown>,
): Promise<Record<string, unknown>>;
export function auditCatalogOsv(
  rootDir: string,
  options?: { fetch?: typeof fetch; endpoint?: string; timeoutMs?: number },
): Promise<Record<string, unknown>>;
export function formatOsvAuditMarkdown(report: Record<string, unknown>): string;
export function classifyTrustLevel(
  manifest: Record<string, unknown>,
  options?: { registryPolicy?: RegistryPolicy },
): {
  level: 'L0' | 'L1' | 'L2' | 'L3';
  label: string;
  criteria: Record<string, boolean>;
  missingForNextLevel: string[];
};
export function scanIndirectPromptInjection(
  document: unknown,
  label: string,
): { ok: boolean; errors: string[]; warnings: string[] };
export function validateInstallCommandSafety(
  manifest: Record<string, unknown>,
  label: string,
): { ok: boolean; errors: string[]; warnings: string[] };
export function lintManifestSecurity(
  manifest: Record<string, unknown>,
  label: string,
): { ok: boolean; errors: string[]; warnings: string[] };
export function damerauLevenshtein(a: string, b: string): number;
export function validateTyposquatting(
  manifestRecords: Array<Record<string, unknown>>,
  options?: { maxDistance?: number; longSlugDistance?: number },
): { errors: string[]; warnings: string[] };
export function generateRevocationsProjection(
  canonicalRevocations: Record<string, unknown>,
  metadata?: RegistryMetadata,
): Record<string, unknown>;
export function generateSnapshotProjection(
  targetContentsMap: Map<string, string | Buffer>,
  metadata?: RegistryMetadata,
): Record<string, unknown>;
export function signSnapshot(
  snapshot: Record<string, unknown>,
  privateKeyPem: string,
  keyId?: string,
  options?: { expiresAt?: string | null },
): Record<string, unknown>;
export function verifySnapshotSignature(
  snapshot: Record<string, unknown>,
  publicKeyPem: string,
  options?: { referenceDate?: Date },
): { ok: boolean; keyId?: string; expiresAt?: string | null; code?: string; error: string | null };
export function verifySnapshotTarget(
  snapshot: Record<string, unknown>,
  relPath: string,
  rawContent: string | Buffer,
): { ok: boolean; expectedSha256: string | null; actualSha256: string | null; reason: string | null };
export function auditCatalogFreshness(
  rootDir: string,
  options?: { referenceDate?: Date; checkUrls?: boolean; fetch?: typeof fetch },
): Promise<Record<string, unknown>>;
export function checkUpstreamReleases(
  rootDir: string,
  options?: { fetch?: typeof fetch; githubToken?: string | null },
): Promise<Record<string, unknown>>;

export function createLocalDataSource(rootDir: string): Record<string, unknown>;
export function createRemoteDataSource(
  baseUrl: string,
  options?: { fetch?: typeof fetch; timeoutMs?: number },
): Record<string, unknown>;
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

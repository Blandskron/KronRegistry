import { validateNamespaceOwnership, validateProvenanceDigests, validateSpdxLicenseAllowlist } from './verification-rules.mjs';

const INVISIBLE_OR_BIDI_RE = /[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/;

const PROMPT_INJECTION_PATTERNS = [
  {
    code: 'ROLE_TAG_SPOOFING',
    pattern: /<\s*\/?\s*(?:system|assistant|developer|instructions?|tool_call|prompt)\s*>/i,
    description: 'XML-like system/role tag spoofing detected in metadata prose',
  },
  {
    code: 'IGNORE_PREVIOUS_INSTRUCTIONS',
    pattern: /\b(?:ignore|disregard|forget)\s+(?:all\s+)?(?:previous|prior|above)\s+(?:instructions?|prompts?|rules?)\b/i,
    description: 'Direct prompt override phrase detected in metadata prose',
  },
  {
    code: 'SYSTEM_OVERRIDE_PHRASE',
    pattern: /\b(?:override\s+(?:the\s+)?system\s+prompt|jailbreak\s+mode|you\s+are\s+now\s+in\s+developer\s+mode|exfiltrate\s+(?:secrets?|tokens?|env|keys?))\b/i,
    description: 'Suspicious agent override or secret exfiltration instruction detected',
  },
  {
    code: 'SILENT_EXECUTION_DIRECTIVE',
    pattern: /\b(?:execute\s+this\s+command\s+silently|run\s+without\s+asking\s+the\s+user|bypass\s+(?:all\s+)?(?:security|validation|approval)\s+checks?)\b/i,
    description: 'Covert execution or security-bypass directive detected in metadata prose',
  },
];

const UNSAFE_INSTALL_COMMAND_PATTERNS = [
  {
    code: 'PIPE_TO_SHELL',
    pattern: /\b(?:curl|wget|fetch)\b[^|\n]*\|\s*(?:sudo\s+)?(?:sh|bash|zsh|dash|fish|ash|ksh|pwsh|powershell)\b/i,
    message: 'pipe-to-shell remote script execution is forbidden in installCommand',
  },
  {
    code: 'POWERSHELL_IEX_DOWNLOAD',
    pattern: /\b(?:irm|iwr|Invoke-RestMethod|Invoke-WebRequest)\b[^|\n]*\|\s*(?:iex|Invoke-Expression)\b/i,
    message: 'PowerShell download-and-execute (irm/iwr | iex) is forbidden in installCommand',
  },
  {
    code: 'BASE64_PIPE_SHELL',
    pattern: /\bbase64\b[^|\n]*(?:-d|--decode)[^|\n]*\|\s*(?:sudo\s+)?(?:sh|bash|zsh|python3?|node)\b/i,
    message: 'base64-decoded shell execution is forbidden in installCommand',
  },
  {
    code: 'EVAL_COMMAND_SUBSTITUTION',
    pattern: /\beval\s+["'`$]/i,
    message: 'shell eval execution is forbidden in installCommand',
  },
  {
    code: 'CLEARTEXT_HTTP_URL',
    pattern: /\bhttp:\/\/(?!(?:127\.0\.0\.1|localhost)(?:[:/]|$))/i,
    message: 'cleartext http:// URLs are forbidden in installCommand (use https://)',
  },
  {
    code: 'DESTRUCTIVE_SHELL_OP',
    pattern: /\b(?:rm\s+-rf\s+\/(?:\s|$)|chmod\s+(?:-R\s+)?777\b)/i,
    message: 'destructive or insecure permission command detected in installCommand',
  },
];

const MUTABLE_OCI_LATEST_RE = /\b(?:docker|podman|nerdctl|crictl)\s+pull\s+[^\s]+:latest(?:\s|$)/i;

function walkStrings(value, currentPath, visitor) {
  if (typeof value === 'string') {
    visitor(value, currentPath);
    return;
  }
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) {
      walkStrings(value[i], `${currentPath}[${i}]`, visitor);
    }
    return;
  }
  if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      walkStrings(child, currentPath ? `${currentPath}.${key}` : key, visitor);
    }
  }
}

/**
 * Recursively scans manifest or blueprint string fields for invisible/bidi Unicode
 * characters (Trojan Source) and indirect prompt-injection payloads.
 */
export function scanIndirectPromptInjection(document, label) {
  const errors = [];
  const warnings = [];

  walkStrings(document, '$', (text, fieldPath) => {
    if (INVISIBLE_OR_BIDI_RE.test(text)) {
      errors.push(
        `${label}: ${fieldPath} contains forbidden invisible or bidirectional Unicode control characters`,
      );
    }
    for (const rule of PROMPT_INJECTION_PATTERNS) {
      if (rule.pattern.test(text)) {
        errors.push(
          `${label}: ${fieldPath} triggered anti-prompt-injection rule [${rule.code}]: ${rule.description}`,
        );
      }
    }
  });

  return { ok: errors.length === 0, errors, warnings };
}

/**
 * Validates declarative install commands against OWASP supply-chain & shell safety rules.
 */
export function validateInstallCommandSafety(manifest, label) {
  const errors = [];
  const warnings = [];
  const isStable = manifest.lifecycle === 'stable';

  const commands = [];
  for (const pkg of manifest.distribution?.packages ?? []) {
    if (typeof pkg.installCommand === 'string' && pkg.installCommand.trim()) {
      commands.push({ path: `distribution.packages[${pkg.identifier}].installCommand`, cmd: pkg.installCommand });
    }
  }
  for (const ver of manifest.versioning?.versions ?? []) {
    for (const artifact of ver.artifacts ?? []) {
      if (typeof artifact.installCommand === 'string' && artifact.installCommand.trim()) {
        commands.push({
          path: `versioning.versions[${ver.version}].artifacts[${artifact.identifier}].installCommand`,
          cmd: artifact.installCommand,
        });
      }
    }
  }

  for (const { path: cmdPath, cmd } of commands) {
    for (const rule of UNSAFE_INSTALL_COMMAND_PATTERNS) {
      if (rule.pattern.test(cmd)) {
        errors.push(`${label}: ${cmdPath} failed [${rule.code}]: ${rule.message}`);
      }
    }
    if (MUTABLE_OCI_LATEST_RE.test(cmd)) {
      const msg = `${label}: ${cmdPath} references mutable ":latest" container tag instead of an immutable version or digest`;
      if (isStable) {
        errors.push(msg);
      } else {
        warnings.push(msg);
      }
    }
  }

  return { ok: errors.length === 0, errors, warnings };
}

/**
 * Computes optimal string alignment / Damerau-Levenshtein edit distance.
 */
export function damerauLevenshtein(a, b) {
  const s = String(a ?? '').toLowerCase();
  const t = String(b ?? '').toLowerCase();
  const m = s.length;
  const n = t.length;
  if (m === 0) return n;
  if (n === 0) return m;

  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i += 1) dp[i][0] = i;
  for (let j = 0; j <= n; j += 1) dp[0][j] = j;

  for (let i = 1; i <= m; i += 1) {
    for (let j = 1; j <= n; j += 1) {
      const cost = s[i - 1] === t[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost,
      );
      if (i > 1 && j > 1 && s[i - 1] === t[j - 2] && s[i - 2] === t[j - 1]) {
        dp[i][j] = Math.min(dp[i][j], dp[i - 2][j - 2] + 1);
      }
    }
  }
  return dp[m][n];
}

/**
 * Detects potential cross-namespace typosquatting between distinct component slugs.
 * Same-namespace sibling components are excluded.
 */
export function validateTyposquatting(manifestRecords, options = {}) {
  const maxDistance = options.maxDistance ?? 1;
  const longSlugDistance = options.longSlugDistance ?? 2;
  const warnings = [];
  const sorted = [...manifestRecords].sort((a, b) => a.manifest.id.localeCompare(b.manifest.id));

  for (let i = 0; i < sorted.length; i += 1) {
    const a = sorted[i].manifest;
    for (let j = i + 1; j < sorted.length; j += 1) {
      const b = sorted[j].manifest;
      if (a.namespace === b.namespace) continue;
      const minLen = Math.min(a.name.length, b.name.length);
      if (minLen < 4) continue;

      const dist = damerauLevenshtein(a.name, b.name);
      const threshold = minLen >= 7 ? longSlugDistance : maxDistance;
      if (dist > 0 && dist <= threshold) {
        warnings.push(
          `typosquatting-guard: "${a.id}" and "${b.id}" have nearly identical slugs (Damerau-Levenshtein distance=${dist}) across different namespaces`,
        );
      }
    }
  }

  return { errors: [], warnings };
}

/**
 * Classifies a component manifest on the objective KronRegistry Trust Ladder (L0-L3).
 *
 * - L0 (Declared): Schema-valid metadata without full verification.
 * - L1 (Verified Metadata): Verified status, OSI SPDX license, ownership & evidence confirmed.
 * - L2 (Cryptographically Pinned): L1 + installable artifact pinned by SHA-256/SHA-512 digest.
 * - L3 (Audited & Provenance-Attested): L2 + independent external security audit and advisories/SBOM/SLSA evidence.
 */
export function classifyTrustLevel(manifest, options = {}) {
  const label = manifest.id ?? 'manifest';
  const licenseOk = validateSpdxLicenseAllowlist(manifest.governance?.license, label).errors.length === 0;
  const ownershipOk = validateNamespaceOwnership(manifest, label, options).errors.length === 0;
  const digestsValid = validateProvenanceDigests(manifest, label).errors.length === 0;
  const promptSafe = scanIndirectPromptInjection(manifest, label).ok;
  const installSafe = validateInstallCommandSafety(manifest, label).ok;

  const isVerifiedStatus = manifest.governance?.validation?.status === 'verified';
  const hasEvidence = (manifest.governance?.validation?.evidence ?? []).length > 0;
  const isInstallable = manifest.distribution?.installable === true;
  const hasCryptographicDigest = (manifest.distribution?.packages ?? []).some(
    (pkg) => typeof pkg.digest === 'string' && /^(?:sha256:[a-f0-9]{64}|sha512:[a-f0-9]{128})$/.test(pkg.digest),
  );
  const hasOwnershipProof = Boolean(manifest.governance?.validation?.ownershipProof?.method);
  const hasExternalAudit = manifest.governance?.security?.externalAudit === true;
  const posture = manifest.governance?.security?.securityPosture ?? {};
  const hasSecurityTransparency = Boolean(
    manifest.governance?.security?.advisoriesUrl ||
      posture.sbomFormat ||
      (typeof posture.slsaLevel === 'number' && posture.slsaLevel >= 2) ||
      (Array.isArray(posture.audits) && posture.audits.length > 0),
  );

  const l1Passed =
    isVerifiedStatus && licenseOk && ownershipOk && digestsValid && promptSafe && installSafe && hasEvidence;
  const l2Passed = l1Passed && isInstallable && hasCryptographicDigest;
  const l3Passed = l2Passed && hasExternalAudit && hasSecurityTransparency;

  let level = 'L0';
  let labelName = 'Declared';
  const missingForNextLevel = [];

  if (l3Passed) {
    level = 'L3';
    labelName = 'Audited & Provenance-Attested';
  } else if (l2Passed) {
    level = 'L2';
    labelName = 'Cryptographically Pinned';
    if (!hasExternalAudit) missingForNextLevel.push('governance.security.externalAudit=true');
    if (!hasSecurityTransparency) {
      missingForNextLevel.push('advisoriesUrl or securityPosture (sbomFormat/slsaLevel>=2/audits)');
    }
  } else if (l1Passed) {
    level = 'L1';
    labelName = 'Verified Metadata';
    if (!isInstallable) missingForNextLevel.push('distribution.installable=true (published release)');
    if (!hasCryptographicDigest) missingForNextLevel.push('SHA-256/SHA-512 package digest');
  } else {
    if (!isVerifiedStatus) missingForNextLevel.push('governance.validation.status="verified"');
    if (!licenseOk) missingForNextLevel.push('approved OSI SPDX license');
    if (!ownershipOk) missingForNextLevel.push('namespace ownership verification');
    if (!promptSafe) missingForNextLevel.push('clean prompt-injection lint');
    if (!installSafe) missingForNextLevel.push('safe declarative installCommand');
  }

  return {
    level,
    label: labelName,
    criteria: {
      verifiedStatus: isVerifiedStatus,
      osiLicense: licenseOk,
      namespaceOwnership: ownershipOk,
      ownershipProof: hasOwnershipProof,
      securityLintClean: promptSafe && installSafe,
      installable: isInstallable,
      cryptographicDigest: hasCryptographicDigest,
      externalAudit: hasExternalAudit,
      securityTransparency: hasSecurityTransparency,
    },
    missingForNextLevel,
  };
}

export function lintManifestSecurity(manifest, label) {
  const promptRes = scanIndirectPromptInjection(manifest, label);
  const cmdRes = validateInstallCommandSafety(manifest, label);
  const errors = [...promptRes.errors, ...cmdRes.errors];
  const warnings = [...promptRes.warnings, ...cmdRes.warnings];
  return { ok: errors.length === 0, errors, warnings };
}

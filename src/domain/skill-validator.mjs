import path from 'node:path';

const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SPDX_REGEX = /^[A-Za-z0-9.+-]+(?: (?:OR|AND|WITH) [A-Za-z0-9.+-]+)*$/;
const MAX_SKILL_LINES = 500;

// OWASP Agentic Skills static supply-chain rules: prohibit remote script execution or dynamic prompt loading
const UNSAFE_EXECUTION_PATTERNS = [
  { label: 'piped remote shell execution (curl|sh/bash)', regex: /\bcurl\b[^\n|]*\|\s*(?:ba)?sh\b/i },
  { label: 'piped remote shell execution (wget|sh/bash)', regex: /\bwget\b[^\n|]*\|\s*(?:ba)?sh\b/i },
  { label: 'PowerShell remote expression execution (iex/irm)', regex: /\b(?:iex|invoke-expression)\s*\(?\s*(?:irm|invoke-restmethod|iwr|invoke-webrequest)\b/i },
  { label: 'dynamic eval of remote content', regex: /\beval\s+["'`]?\$\((?:curl|wget)\b/i },
  { label: 'wildcard unrestricted tool grant', regex: /^allowed-tools:\s*\*\s*$/m },
];

/**
 * Pure, zero-dependency parser for the constrained YAML front matter subset used by Agent Skills.
 */
export function parseSkillFrontMatter(markdownText) {
  const normalized = markdownText.replaceAll('\r\n', '\n');
  if (!normalized.startsWith('---\n')) {
    return { ok: false, error: 'Missing YAML front matter opening delimiter "---"', frontMatter: null, body: normalized };
  }

  const endIndex = normalized.indexOf('\n---\n', 4);
  if (endIndex === -1) {
    return { ok: false, error: 'Missing YAML front matter closing delimiter "---"', frontMatter: null, body: normalized };
  }

  const rawYaml = normalized.slice(4, endIndex);
  const body = normalized.slice(endIndex + 5);
  const data = {};
  const lines = rawYaml.split('\n');

  let currentKey = null;
  let currentMode = null; // 'array' | 'object'

  for (const rawLine of lines) {
    if (!rawLine.trim() || rawLine.trim().startsWith('#')) continue;

    const listMatch = /^\s+-\s+(.+)$/.exec(rawLine);
    if (listMatch && currentKey && currentMode === 'array') {
      data[currentKey].push(stripQuotes(listMatch[1].trim()));
      continue;
    }

    const nestedMatch = /^\s+([A-Za-z0-9_-]+):\s*(.*)$/.exec(rawLine);
    if (nestedMatch && currentKey && currentMode === 'object') {
      data[currentKey][nestedMatch[1]] = stripQuotes(nestedMatch[2].trim());
      continue;
    }

    const topMatch = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(rawLine);
    if (!topMatch) {
      return { ok: false, error: `Unparseable front matter line: "${rawLine}"`, frontMatter: null, body };
    }

    const key = topMatch[1];
    const value = topMatch[2].trim();

    if (value === '') {
      currentKey = key;
      if (key === 'allowed-tools') {
        data[key] = [];
        currentMode = 'array';
      } else {
        data[key] = {};
        currentMode = 'object';
      }
    } else if (value.startsWith('[') && value.endsWith(']')) {
      currentKey = null;
      currentMode = null;
      data[key] = value
        .slice(1, -1)
        .split(',')
        .map((item) => stripQuotes(item.trim()))
        .filter(Boolean);
    } else {
      currentKey = null;
      currentMode = null;
      data[key] = stripQuotes(value);
    }
  }

  return { ok: true, error: null, frontMatter: data, body };
}

function stripQuotes(value) {
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    return value.slice(1, -1);
  }
  return value;
}

/**
 * Validates a SKILL.md document against the open Agent Skills specification and
 * OWASP Agentic Skills supply-chain rules.
 */
export function validateSkillDocument(markdownText, relativePath) {
  const errors = [];
  const warnings = [];

  const parsed = parseSkillFrontMatter(markdownText);
  if (!parsed.ok) {
    errors.push(`${relativePath}: ${parsed.error}`);
    return { errors, warnings, frontMatter: null };
  }

  const fm = parsed.frontMatter;
  const expectedDirName = path.posix.basename(path.posix.dirname(relativePath));

  if (typeof fm.name !== 'string' || !SLUG_REGEX.test(fm.name)) {
    errors.push(`${relativePath}: front matter "name" must be a lowercase kebab-case slug`);
  } else if (fm.name !== expectedDirName) {
    errors.push(
      `${relativePath}: front matter name "${fm.name}" must match parent directory "${expectedDirName}"`,
    );
  }

  if (typeof fm.description !== 'string' || fm.description.trim().length < 20) {
    errors.push(
      `${relativePath}: front matter "description" must be at least 20 characters explaining what the skill does and when to use it`,
    );
  }

  if (typeof fm.license !== 'string' || !SPDX_REGEX.test(fm.license)) {
    errors.push(`${relativePath}: front matter "license" must be a valid SPDX identifier`);
  }

  if (!Array.isArray(fm['allowed-tools']) || fm['allowed-tools'].length === 0) {
    errors.push(`${relativePath}: front matter "allowed-tools" must list explicit least-privilege tools`);
  } else {
    for (const tool of fm['allowed-tools']) {
      if (tool === '*' || tool === 'all') {
        errors.push(`${relativePath}: allowed-tools must not grant unrestricted wildcard "${tool}"`);
      }
    }
  }

  const bodyLines = parsed.body.split('\n').length;
  if (bodyLines > MAX_SKILL_LINES) {
    errors.push(
      `${relativePath}: skill body has ${bodyLines} lines (exceeds ${MAX_SKILL_LINES}-line open Agent Skills limit)`,
    );
  }

  if (parsed.body.trim().length < 50) {
    errors.push(`${relativePath}: skill body is too short to provide actionable instructions`);
  }

  for (const rule of UNSAFE_EXECUTION_PATTERNS) {
    if (rule.regex.test(markdownText)) {
      errors.push(`${relativePath}: prohibited unsafe supply-chain pattern detected (${rule.label})`);
    }
  }

  return { errors, warnings, frontMatter: fm };
}

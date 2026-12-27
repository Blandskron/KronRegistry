import { compareSemver, parseSemver } from './semver.mjs';

const PARTIAL_VERSION_REGEX =
  /^(0|[1-9][0-9]*|x|X|\*)(?:\.(0|[1-9][0-9]*|x|X|\*))?(?:\.(0|[1-9][0-9]*|x|X|\*))?(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/;

const TOKEN_REGEX = /^(>=|<=|!=|==|=|>|<|\^|~)?(.+)$/;

function isWildcard(part) {
  return part === undefined || part === '*' || part === 'x' || part === 'X';
}

function parsePartialVersion(raw) {
  const match = PARTIAL_VERSION_REGEX.exec(raw);
  if (!match) {
    throw new Error(`Invalid version token "${raw}"`);
  }

  const majorWild = isWildcard(match[1]);
  const minorWild = isWildcard(match[2]);
  const patchWild = isWildcard(match[3]);

  if (majorWild && (!minorWild || !patchWild)) {
    throw new Error(`Invalid wildcard version "${raw}"`);
  }
  if (minorWild && !patchWild) {
    throw new Error(`Invalid wildcard version "${raw}"`);
  }

  const prerelease = match[4] ? match[4].split('.') : [];
  if (prerelease.length > 0 && (majorWild || minorWild || patchWild)) {
    throw new Error(`Prerelease tag requires full major.minor.patch version in "${raw}"`);
  }

  return {
    major: majorWild ? null : Number(match[1]),
    minor: minorWild ? null : Number(match[2]),
    patch: patchWild ? null : Number(match[3]),
    prerelease,
  };
}

function formatTuple(major, minor, patch, prerelease = []) {
  const base = `${major}.${minor}.${patch}`;
  return prerelease.length > 0 ? `${base}-${prerelease.join('.')}` : base;
}

function expandToken(token) {
  const match = TOKEN_REGEX.exec(token);
  if (!match) {
    throw new Error(`Invalid comparator "${token}"`);
  }

  const operator = match[1] ?? '';
  const versionRaw = match[2];
  const parsed = parsePartialVersion(versionRaw);

  // Wildcard "*" / "x"
  if (parsed.major === null) {
    if (operator !== '' && operator !== '=' && operator !== '==') {
      throw new Error(`Operator "${operator}" cannot be used with wildcard "${versionRaw}"`);
    }
    return [{ op: '*', version: '0.0.0', hasPrerelease: false }];
  }

  const hasPre = parsed.prerelease.length > 0;
  const full = formatTuple(parsed.major, parsed.minor ?? 0, parsed.patch ?? 0, parsed.prerelease);

  if (operator === '^') {
    const lower = { op: '>=', version: full, hasPrerelease: hasPre };
    let upperVersion;
    if (parsed.major > 0) {
      upperVersion = formatTuple(parsed.major + 1, 0, 0);
    } else if (parsed.minor === null) {
      upperVersion = formatTuple(1, 0, 0);
    } else if (parsed.minor > 0 || parsed.patch === null) {
      upperVersion = formatTuple(0, parsed.minor + 1, 0);
    } else {
      upperVersion = formatTuple(0, 0, parsed.patch + 1);
    }
    return [lower, { op: '<', version: upperVersion, hasPrerelease: false, upperBound: true }];
  }

  if (operator === '~') {
    const lower = { op: '>=', version: full, hasPrerelease: hasPre };
    const upperVersion =
      parsed.minor === null
        ? formatTuple(parsed.major + 1, 0, 0)
        : formatTuple(parsed.major, parsed.minor + 1, 0);
    return [lower, { op: '<', version: upperVersion, hasPrerelease: false, upperBound: true }];
  }

  // Exact or wildcard-partial (e.g., "1.x", "1.2", "=1.0.4", "==1.0.4", "1.0.4")
  if (operator === '' || operator === '=' || operator === '==') {
    if (parsed.minor === null) {
      return [
        { op: '>=', version: formatTuple(parsed.major, 0, 0), hasPrerelease: false },
        { op: '<', version: formatTuple(parsed.major + 1, 0, 0), hasPrerelease: false, upperBound: true },
      ];
    }
    if (parsed.patch === null) {
      return [
        { op: '>=', version: formatTuple(parsed.major, parsed.minor, 0), hasPrerelease: false },
        {
          op: '<',
          version: formatTuple(parsed.major, parsed.minor + 1, 0),
          hasPrerelease: false,
          upperBound: true,
        },
      ];
    }
    return [{ op: '=', version: full, hasPrerelease: hasPre }];
  }

  if (operator === '!=') {
    if (parsed.minor === null || parsed.patch === null) {
      throw new Error(`Inequality comparator "!=" requires exact major.minor.patch in "${token}"`);
    }
    return [{ op: '!=', version: full, hasPrerelease: hasPre }];
  }

  if (operator === '>=') {
    return [{ op: '>=', version: full, hasPrerelease: hasPre }];
  }

  if (operator === '<') {
    return [{ op: '<', version: full, hasPrerelease: hasPre, upperBound: true }];
  }

  if (operator === '<=') {
    if (parsed.minor === null) {
      return [
        { op: '<', version: formatTuple(parsed.major + 1, 0, 0), hasPrerelease: false, upperBound: true },
      ];
    }
    if (parsed.patch === null) {
      return [
        {
          op: '<',
          version: formatTuple(parsed.major, parsed.minor + 1, 0),
          hasPrerelease: false,
          upperBound: true,
        },
      ];
    }
    return [{ op: '<=', version: full, hasPrerelease: hasPre }];
  }

  if (operator === '>') {
    if (parsed.minor === null) {
      return [{ op: '>=', version: formatTuple(parsed.major + 1, 0, 0), hasPrerelease: false }];
    }
    if (parsed.patch === null) {
      return [{ op: '>=', version: formatTuple(parsed.major, parsed.minor + 1, 0), hasPrerelease: false }];
    }
    return [{ op: '>', version: full, hasPrerelease: hasPre }];
  }

  throw new Error(`Unsupported comparator operator "${operator}"`);
}

function normalizeBranchTokens(branchStr) {
  const trimmed = branchStr.trim();
  if (!trimmed) {
    throw new Error('Empty comparator branch in version range');
  }
  // Support both comma-separated (>=1.0.4,<1.1) and space-separated (>=1.0.4 <1.1),
  // and bind space after operators (">= 1.0.4" -> ">=1.0.4").
  const normalized = trimmed
    .replaceAll(',', ' ')
    .replace(/(>=|<=|!=|==|=|>|<|\^|~)\s+/g, '$1');
  return normalized.split(/\s+/).filter(Boolean);
}

/**
 * Parses a SemVer range expression supporting exact versions, >=, <=, >, <, !=, ^, ~,
 * wildcards, comma/space AND conjunctions, and || OR disjunctions.
 */
export function parseSemverRange(rangeStr) {
  if (typeof rangeStr !== 'string' || rangeStr.trim().length === 0) {
    throw new Error('Version range must be a non-empty string');
  }

  const rawBranches = rangeStr.split('||');
  const branches = rawBranches.map((branchStr) => {
    const tokens = normalizeBranchTokens(branchStr);
    const comparators = [];
    for (const token of tokens) {
      comparators.push(...expandToken(token));
    }
    return comparators;
  });

  return { raw: rangeStr.trim(), branches };
}

export function isValidSemverRange(rangeStr) {
  try {
    parseSemverRange(rangeStr);
    return true;
  } catch {
    return false;
  }
}

function matchesComparator(versionParsed, comparator) {
  if (comparator.op === '*') return true;
  const cmp = compareSemver(versionParsed.raw, comparator.version);

  if (comparator.op === '=') return cmp === 0;
  if (comparator.op === '!=') return cmp !== 0;
  if (comparator.op === '>=') return cmp >= 0;
  if (comparator.op === '<=') return cmp <= 0;
  if (comparator.op === '>') return cmp > 0;
  if (comparator.op === '<') {
    if (cmp >= 0) return false;
    // Prevent prereleases of the upper-bound release (e.g., 1.1.0-alpha.1) from matching <1.1.0
    if (comparator.upperBound && !comparator.hasPrerelease && versionParsed.prerelease.length > 0) {
      const boundParsed = parseSemver(comparator.version);
      if (
        boundParsed &&
        versionParsed.major === boundParsed.major &&
        versionParsed.minor === boundParsed.minor &&
        versionParsed.patch === boundParsed.patch
      ) {
        return false;
      }
    }
    return true;
  }
  return false;
}

function matchesBranch(versionParsed, comparators, includePrerelease) {
  for (const comparator of comparators) {
    if (!matchesComparator(versionParsed, comparator)) {
      return false;
    }
  }

  if (versionParsed.prerelease.length > 0 && !includePrerelease) {
    const allowedByComparator = comparators.some((comparator) => {
      if (!comparator.hasPrerelease) return false;
      const compParsed = parseSemver(comparator.version);
      return (
        compParsed !== null &&
        compParsed.major === versionParsed.major &&
        compParsed.minor === versionParsed.minor &&
        compParsed.patch === versionParsed.patch
      );
    });
    if (!allowedByComparator) {
      return false;
    }
  }

  return true;
}

export function satisfiesRange(version, rangeStr, options = {}) {
  const versionParsed = parseSemver(version);
  if (!versionParsed) return false;
  const parsedRange = typeof rangeStr === 'string' ? parseSemverRange(rangeStr) : rangeStr;
  const includePrerelease = options.includePrerelease === true;
  return parsedRange.branches.some((branch) => matchesBranch(versionParsed, branch, includePrerelease));
}

export function satisfiesAllRanges(version, rangeList, options = {}) {
  for (const range of rangeList) {
    if (!satisfiesRange(version, range, options)) {
      return false;
    }
  }
  return true;
}

/**
 * Returns the highest SemVer version from `versions` satisfying every constraint in `rangeOrList`.
 * Prefers stable releases over prereleases when `preferStable` is true (default).
 */
export function maxSatisfying(versions, rangeOrList, options = {}) {
  const ranges = Array.isArray(rangeOrList) ? rangeOrList : [rangeOrList];
  const parsedRanges = ranges.map((range) =>
    typeof range === 'string' ? parseSemverRange(range) : range,
  );
  const preferStable = options.preferStable !== false;
  const includePrerelease = options.includePrerelease === true;

  const validVersions = versions.filter((v) => parseSemver(v) !== null);
  const sortedDesc = [...validVersions].sort((a, b) => compareSemver(b, a));

  if (preferStable) {
    const stableMatch = sortedDesc.find((version) => {
      const parsed = parseSemver(version);
      return parsed.prerelease.length === 0 && satisfiesAllRanges(version, parsedRanges, { includePrerelease: false });
    });
    if (stableMatch) return stableMatch;
  }

  return (
    sortedDesc.find((version) => satisfiesAllRanges(version, parsedRanges, { includePrerelease })) ??
    null
  );
}

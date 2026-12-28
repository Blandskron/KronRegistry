import { loadCanonicalCatalog } from './registry-builder.mjs';

const DEFAULT_WARNING_DAYS = 90;
const DEFAULT_ERROR_DAYS = 180;
const DEFAULT_SOON_DAYS = 75;

function daysBetween(isoDate, referenceDate) {
  const verifiedMs = Date.parse(`${isoDate}T00:00:00Z`);
  const refMs = Date.UTC(
    referenceDate.getUTCFullYear(),
    referenceDate.getUTCMonth(),
    referenceDate.getUTCDate(),
  );
  return Math.floor((refMs - verifiedMs) / (1000 * 60 * 60 * 24));
}

function classifyFreshness(ageDays, warningDays, errorDays, soonDays) {
  if (ageDays < -1) return 'invalid-future';
  if (ageDays > errorDays) return 'expired';
  if (ageDays > warningDays) return 'warning';
  if (ageDays >= soonDays) return 'review-soon';
  return 'fresh';
}

async function checkUrlReachable(url, fetchImpl) {
  try {
    const head = await fetchImpl(url, { method: 'HEAD', redirect: 'follow' });
    if (head.ok) return { url, ok: true, status: head.status };
    const get = await fetchImpl(url, { method: 'GET', redirect: 'follow' });
    return { url, ok: get.ok, status: get.status };
  } catch (error) {
    return { url, ok: false, status: null, error: error.message };
  }
}

/**
 * Audits verification freshness across all canonical component manifests and blueprints.
 * Optional `checkUrls` performs live HTTPS reachability probes (disabled by default).
 */
export async function auditCatalogFreshness(rootDir, options = {}) {
  const referenceDate = options.referenceDate ?? new Date();
  const warningDays = options.warningDays ?? DEFAULT_WARNING_DAYS;
  const errorDays = options.errorDays ?? DEFAULT_ERROR_DAYS;
  const soonDays = options.soonDays ?? DEFAULT_SOON_DAYS;
  const checkUrls = options.checkUrls === true;
  const fetchImpl = options.fetch ?? globalThis.fetch;

  const { manifestRecords, blueprintRecords } = await loadCanonicalCatalog(rootDir);
  const items = [];

  for (const { manifest, relativePath } of manifestRecords) {
    const verifiedAt = manifest.governance.validation.verifiedAt;
    const ageDays = daysBetween(verifiedAt, referenceDate);
    const status = classifyFreshness(ageDays, warningDays, errorDays, soonDays);
    const entry = {
      kind: 'component',
      id: manifest.id,
      path: relativePath,
      lifecycle: manifest.lifecycle,
      validationStatus: manifest.governance.validation.status,
      verifiedAt,
      ageDays,
      daysUntilWarning: Math.max(0, warningDays - ageDays),
      daysUntilExpiry: Math.max(0, errorDays - ageDays),
      status,
    };

    if (checkUrls) {
      const urlsToCheck = [
        ...new Set([
          manifest.vendor.repository,
          ...(manifest.governance.validation.evidence ?? []).map((e) => e.url),
        ]),
      ];
      entry.urlChecks = [];
      for (const url of urlsToCheck) {
        entry.urlChecks.push(await checkUrlReachable(url, fetchImpl));
      }
    }

    items.push(entry);
  }

  for (const { blueprint, relativePath } of blueprintRecords) {
    const verifiedAt = blueprint.governance.validation.verifiedAt;
    const ageDays = daysBetween(verifiedAt, referenceDate);
    const status = classifyFreshness(ageDays, warningDays, errorDays, soonDays);
    items.push({
      kind: 'blueprint',
      id: blueprint.id,
      path: relativePath,
      lifecycle: blueprint.maturity,
      validationStatus: blueprint.governance.validation.status,
      verifiedAt,
      ageDays,
      daysUntilWarning: Math.max(0, warningDays - ageDays),
      daysUntilExpiry: Math.max(0, errorDays - ageDays),
      status,
    });
  }

  items.sort((a, b) => a.id.localeCompare(b.id));

  const expiredCount = items.filter((i) => i.status === 'expired' || i.status === 'invalid-future').length;
  const warningCount = items.filter((i) => i.status === 'warning').length;
  const reviewSoonCount = items.filter((i) => i.status === 'review-soon').length;
  const brokenUrlCount = items
    .flatMap((i) => i.urlChecks ?? [])
    .filter((check) => !check.ok).length;

  return {
    ok: expiredCount === 0 && brokenUrlCount === 0,
    referenceDate: referenceDate.toISOString().slice(0, 10),
    thresholds: { soonDays, warningDays, errorDays },
    summary: {
      total: items.length,
      fresh: items.filter((i) => i.status === 'fresh').length,
      reviewSoon: reviewSoonCount,
      warning: warningCount,
      expired: expiredCount,
      brokenUrls: brokenUrlCount,
    },
    items,
  };
}

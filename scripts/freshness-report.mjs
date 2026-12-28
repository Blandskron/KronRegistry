#!/usr/bin/env node
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { auditCatalogFreshness } from '../src/application/freshness-auditor.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

function formatMarkdown(report) {
  const lines = [
    `# KronRegistry Freshness Audit (${report.referenceDate})`,
    '',
    `- **Status:** ${report.ok ? 'PASS' : 'FAIL'}`,
    `- **Total entries:** ${report.summary.total} (Fresh: ${report.summary.fresh}, Review soon: ${report.summary.reviewSoon}, Warning: ${report.summary.warning}, Expired: ${report.summary.expired}, Broken URLs: ${report.summary.brokenUrls})`,
    '',
    '| Kind | ID | Lifecycle | Verified At | Age (days) | Status |',
    '|---|---|---|---|---|---|',
  ];
  for (const item of report.items) {
    lines.push(
      `| ${item.kind} | \`${item.id}\` | ${item.lifecycle} | ${item.verifiedAt} | ${item.ageDays} | ${item.status} |`,
    );
  }
  return `${lines.join('\n')}\n`;
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const jsonMode = args.has('--json');
  const markdownMode = args.has('--markdown');
  const checkUrls = args.has('--check-urls');

  const report = await auditCatalogFreshness(rootDir, { checkUrls });

  if (jsonMode) {
    console.log(JSON.stringify(report, null, 2));
  } else if (markdownMode) {
    process.stdout.write(formatMarkdown(report));
  } else {
    console.log(
      `KronRegistry freshness audit (${report.referenceDate}): ${report.ok ? 'PASS' : 'FAIL'} (${report.summary.fresh}/${report.summary.total} fresh, ${report.summary.warning} warnings, ${report.summary.expired} expired)`,
    );
    for (const item of report.items) {
      console.log(
        `  - [${item.status}] ${item.kind} ${item.id} (verified ${item.verifiedAt}, age ${item.ageDays}d)`,
      );
    }
  }

  if (!report.ok) {
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(`Freshness audit failed: ${error.message}`);
  process.exitCode = 1;
});

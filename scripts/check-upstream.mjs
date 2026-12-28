#!/usr/bin/env node
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkUpstreamReleases } from '../src/application/release-monitor.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

function formatMarkdown(report) {
  const lines = [
    '# KronRegistry Upstream Release Monitor (Human Review Required)',
    '',
    `> ${report.reviewPolicy}`,
    '',
    `- **Total checked:** ${report.summary.total} (Up to date: ${report.summary.upToDate}, Unreleased: ${report.summary.unreleased}, Updates available: ${report.summary.updatesAvailable}, Failed checks: ${report.summary.failed})`,
    '',
    '| Component | Recorded | Upstream | Source | Status |',
    '|---|---|---|---|---|',
  ];
  for (const item of report.items) {
    lines.push(
      `| \`${item.id}\` | ${item.recordedLatest ?? 'unreleased'} | ${item.upstreamLatest ?? 'none'} | ${item.source} | ${item.status} |`,
    );
  }
  return `${lines.join('\n')}\n`;
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const jsonMode = args.has('--json');
  const markdownMode = args.has('--markdown');

  const report = await checkUpstreamReleases(rootDir);

  if (jsonMode) {
    console.log(JSON.stringify(report, null, 2));
  } else if (markdownMode) {
    process.stdout.write(formatMarkdown(report));
  } else {
    console.log(
      `Upstream release monitor: ${report.summary.updatesAvailable} update(s) awaiting human review (${report.summary.upToDate} up to date, ${report.summary.unreleased} unreleased, ${report.summary.failed} failed)`,
    );
    for (const item of report.items) {
      console.log(
        `  - [${item.status}] ${item.id}: recorded=${item.recordedLatest ?? 'unreleased'} upstream=${item.upstreamLatest ?? 'none'} (${item.source})`,
      );
    }
  }
}

main().catch((error) => {
  console.error(`Upstream release monitor failed: ${error.message}`);
  process.exitCode = 1;
});

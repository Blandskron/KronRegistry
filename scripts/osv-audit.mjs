#!/usr/bin/env node
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { auditCatalogOsv, formatOsvAuditMarkdown } from '../src/application/osv-auditor.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

export async function runOsvAuditCli(argv) {
  const args = new Set(argv);
  if (args.has('--help') || args.has('-h')) {
    console.log('Usage: kronregistry osv-audit [--json | --markdown]');
    return;
  }

  const report = await auditCatalogOsv(rootDir);
  if (args.has('--json')) {
    console.log(JSON.stringify(report, null, 2));
  } else if (args.has('--markdown')) {
    console.log(formatOsvAuditMarkdown(report));
  } else {
    console.log(
      `OSV Advisory Audit: queried ${report.summary.queriedPackages} package(s), ${report.summary.vulnerablePackages} vulnerable (${report.summary.totalVulnerabilities} advisories).`,
    );
    if (report.error) {
      console.error(`Warning: ${report.error}`);
    }
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  runOsvAuditCli(process.argv.slice(2)).catch((error) => {
    console.error(`OSV audit failed: ${error.message}`);
    process.exitCode = 1;
  });
}

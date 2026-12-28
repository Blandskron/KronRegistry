#!/usr/bin/env node
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRegistryPaths } from '../src/config/paths.mjs';
import { validateInterfacesAndFreshness, validateVersioningAndDistribution } from '../src/domain/rules.mjs';
import { validateContributionSubmission } from '../src/domain/verification-rules.mjs';
import { readJson } from '../src/io/json-store.mjs';
import { validateJsonSchema } from '../src/schema/validator.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

async function main() {
  const args = process.argv.slice(2);
  const jsonMode = args.includes('--json');
  const manifestPath = args.find((arg) => !arg.startsWith('--'));

  if (!manifestPath || args.includes('--help') || args.includes('-h')) {
    console.log('Usage: npm run verify:submission -- <path-to-manifest.json> [--json]');
    return;
  }

  const paths = createRegistryPaths(rootDir);
  const [componentSchema, manifest] = await Promise.all([
    readJson(paths.componentSchema),
    readJson(path.resolve(process.cwd(), manifestPath)),
  ]);

  const errors = [];
  const warnings = [];
  const label = path.basename(manifestPath);

  const schemaErrors = validateJsonSchema(manifest, componentSchema);
  errors.push(...schemaErrors.map((e) => `${label} ${e}`));

  if (schemaErrors.length === 0) {
    for (const res of [
      validateVersioningAndDistribution(manifest, label),
      validateInterfacesAndFreshness(manifest, label),
      validateContributionSubmission(manifest, label),
    ]) {
      errors.push(...res.errors);
      warnings.push(...res.warnings);
    }
  }

  const report = {
    ok: errors.length === 0,
    componentId: manifest?.id ?? null,
    namespace: manifest?.namespace ?? null,
    validationLevel: manifest?.governance?.validation?.level ?? null,
    license: manifest?.governance?.license ?? null,
    errors,
    warnings,
  };

  if (jsonMode) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(
      `Submission verification (${report.componentId ?? label}): ${report.ok ? 'PASS' : 'FAIL'}`,
    );
    for (const warning of warnings) console.log(`  [WARN] ${warning}`);
    for (const error of errors) console.error(`  [ERROR] ${error}`);
  }

  if (!report.ok) {
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(`Submission verification failed: ${error.message}`);
  process.exitCode = 1;
});

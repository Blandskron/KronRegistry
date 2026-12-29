#!/usr/bin/env node
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mirrorFederatedCatalog } from '../src/application/mirror.mjs';
import { readJson } from '../src/io/json-store.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

function parseArgs(argv) {
  let configFile = null;
  let outDir = null;
  let jsonMode = false;
  let help = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = () => {
      if (i + 1 >= argv.length) throw new Error(`Missing value for option ${arg}`);
      i += 1;
      return argv[i];
    };
    if (arg === '--help' || arg === '-h') help = true;
    else if (arg === '--json') jsonMode = true;
    else if (arg === '--config' || arg === '-c') configFile = next();
    else if (arg === '--out' || arg === '-o') outDir = next();
    else if (arg.startsWith('--')) throw new Error(`Unknown option: ${arg}`);
    else if (!configFile) configFile = arg;
    else if (!outDir) outDir = arg;
  }

  return { configFile, outDir, jsonMode, help };
}

export async function runMirrorCli(argv) {
  const opts = parseArgs(argv);
  if (opts.help || !opts.configFile || !opts.outDir) {
    console.log(
      'Usage: kronregistry mirror --config <federation.json> --out <output-dir> [--json]',
    );
    if (!opts.help) process.exitCode = 1;
    return;
  }

  const resolvedCfg = path.resolve(opts.configFile);
  const config = await readJson(resolvedCfg);
  const result = await mirrorFederatedCatalog(rootDir, config, opts.outDir, {
    baseDir: path.dirname(resolvedCfg),
  });

  if (opts.jsonMode) {
    console.log(JSON.stringify(result, null, 2));
  } else if (result.ok) {
    console.log(
      `Mirrored ${result.componentCount} component(s) and ${result.blueprintCount} blueprint(s) to ${result.outDir}`,
    );
    console.log(`Catalog digest: ${result.catalogDigest}`);
  } else {
    console.error('Mirror failed: no active registries succeeded.');
  }

  if (!result.ok) process.exitCode = 1;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  runMirrorCli(process.argv.slice(2)).catch((error) => {
    console.error(`Mirror failed: ${error.message}`);
    process.exitCode = 1;
  });
}

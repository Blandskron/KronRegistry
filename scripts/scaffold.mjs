#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scaffoldManifestFromGitHub } from '../src/application/scaffolder.mjs';

function parseArgs(argv) {
  let repo = null;
  let outFile = null;
  let category;
  let namespace;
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
    else if (arg === '--from-github') repo = next();
    else if (arg === '--out' || arg === '-o') outFile = next();
    else if (arg === '--category') category = next();
    else if (arg === '--namespace') namespace = next();
    else if (arg.startsWith('--')) throw new Error(`Unknown option: ${arg}`);
    else if (!repo) repo = arg;
  }

  return { repo, outFile, category, namespace, jsonMode, help };
}

export async function runScaffoldCli(argv = []) {
  const opts = parseArgs(argv);
  if (opts.help || !opts.repo) {
    console.log(
      'Usage: kronregistry scaffold --from-github <owner/repo> [--category <id>] [--namespace <ns>] [--out <file>] [--json]',
    );
    if (!opts.help) process.exitCode = 1;
    return;
  }

  const result = await scaffoldManifestFromGitHub(opts.repo, {
    ...(opts.category ? { category: opts.category } : {}),
    ...(opts.namespace ? { namespace: opts.namespace } : {}),
  });

  if (opts.outFile) {
    const target = path.resolve(opts.outFile);
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, `${JSON.stringify(result.manifest, null, 2)}\n`, 'utf8');
  }

  if (opts.jsonMode || !opts.outFile) {
    console.log(JSON.stringify(opts.jsonMode ? result : result.manifest, null, 2));
  } else {
    console.log(`Wrote provisional manifest draft to ${opts.outFile}`);
    for (const todo of result.todos) {
      console.log(`  - TODO: ${todo}`);
    }
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  runScaffoldCli(process.argv.slice(2)).catch((error) => {
    console.error(`Scaffold failed: ${error.message}`);
    process.exitCode = 1;
  });
}

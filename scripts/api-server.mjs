#!/usr/bin/env node
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createKronRegistryHttpServer } from '../src/api/http-server.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

function parseArgs(argv) {
  let host = '127.0.0.1';
  let port = Number.parseInt(process.env.KRONREGISTRY_PORT ?? '8787', 10);
  let help = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = () => {
      if (i + 1 >= argv.length) throw new Error(`Missing value for ${arg}`);
      i += 1;
      return argv[i];
    };
    if (arg === '--help' || arg === '-h') help = true;
    else if (arg === '--host') host = next();
    else if (arg === '--port') port = Number.parseInt(next(), 10);
    else throw new Error(`Unknown option: ${arg}`);
  }

  return { host, port, help };
}

async function main() {
  const { host, port, help } = parseArgs(process.argv.slice(2));
  if (help) {
    console.log(`Usage: npm run api -- [--host 127.0.0.1] [--port 8787]

Starts the stateless read-only KronRegistry HTTP API and static Web Catalog Explorer.`);
    return;
  }

  const server = await createKronRegistryHttpServer(rootDir);
  server.listen(port, host, () => {
    const addr = server.address();
    console.log(`KronRegistry read-only API & Web Portal listening at http://${addr.address}:${addr.port}/`);
    console.log(`  Portal:   http://${addr.address}:${addr.port}/`);
    console.log(`  OpenAPI:  http://${addr.address}:${addr.port}/api/v1/openapi.json`);
    console.log(`  Health:   http://${addr.address}:${addr.port}/api/v1/health`);
  });
}

main().catch((error) => {
  console.error(`API server failed: ${error.message}`);
  process.exitCode = 1;
});

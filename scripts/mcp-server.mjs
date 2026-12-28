#!/usr/bin/env node
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLocalDataSource, createRemoteDataSource } from '../src/mcp/data-source.mjs';
import { attachStdioTransport, createMcpServer } from '../src/mcp/server.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const defaultRootDir = path.resolve(__dirname, '..');

function parseArgs(argv) {
  let rootDir = defaultRootDir;
  let remoteUrl = null;
  let help = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = () => {
      if (i + 1 >= argv.length) throw new Error(`Missing value for option ${arg}`);
      i += 1;
      return argv[i];
    };

    if (arg === '--help' || arg === '-h') help = true;
    else if (arg === '--root') rootDir = path.resolve(next());
    else if (arg === '--remote') remoteUrl = next();
    else throw new Error(`Unknown option: ${arg}`);
  }

  return { rootDir, remoteUrl, help };
}

function main() {
  const { rootDir, remoteUrl, help } = parseArgs(process.argv.slice(2));
  if (help) {
    process.stderr.write(`Usage: node scripts/mcp-server.mjs [--root <dir> | --remote <https-base-url>]

Starts the read-only KronRegistry Model Context Protocol (MCP) server over stdio.
Defaults to reading local static projections from the repository root.
`);
    return;
  }

  const dataSource = remoteUrl
    ? createRemoteDataSource(remoteUrl)
    : createLocalDataSource(rootDir);

  const server = createMcpServer({
    dataSource,
    serverInfo: { name: 'kronregistry-mcp', version: '1.1.0' },
  });

  attachStdioTransport(server, process.stdin, process.stdout);
}

try {
  main();
} catch (error) {
  process.stderr.write(`MCP server startup failed: ${error.message}\n`);
  process.exitCode = 1;
}

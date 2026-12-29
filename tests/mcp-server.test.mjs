import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { readJson } from '../src/io/json-store.mjs';
import { createLocalDataSource, createRemoteDataSource } from '../src/mcp/data-source.mjs';
import { createMcpServer } from '../src/mcp/server.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

test('MCP server enforces protocol lifecycle, read-only annotations, and all 5 tools locally', async () => {
  const dataSource = createLocalDataSource(repoRoot);
  const server = createMcpServer({ dataSource });

  const initRes = await server.handleMessage({
    jsonrpc: '2.0',
    id: 1,
    method: 'initialize',
    params: { protocolVersion: '2025-11-25', clientInfo: { name: 'test-client', version: '1.0' } },
  });
  assert.equal(initRes.result.protocolVersion, '2025-11-25');
  assert.equal(initRes.result.serverInfo.name, 'kronregistry-mcp');
  assert.ok(initRes.result.capabilities.resources);

  assert.equal(
    await server.handleMessage({ jsonrpc: '2.0', method: 'notifications/initialized' }),
    null,
  );

  const pingRes = await server.handleMessage({ jsonrpc: '2.0', id: 2, method: 'ping' });
  assert.deepEqual(pingRes.result, {});

  // MCP Resources (list, templates/list, read static & template URIs)
  const resList = await server.handleMessage({ jsonrpc: '2.0', id: 201, method: 'resources/list' });
  assert.equal(resList.result.resources.length, 5);
  const readGraph = await server.handleMessage({
    jsonrpc: '2.0',
    id: 206,
    method: 'resources/read',
    params: { uri: 'kronregistry://graph' },
  });
  assert.ok(JSON.parse(readGraph.result.contents[0].text).edgeCount >= 200);
  const resTemplates = await server.handleMessage({
    jsonrpc: '2.0',
    id: 202,
    method: 'resources/templates/list',
  });
  assert.equal(resTemplates.result.resourceTemplates.length, 2);

  const readDisc = await server.handleMessage({
    jsonrpc: '2.0',
    id: 203,
    method: 'resources/read',
    params: { uri: 'kronregistry://discovery' },
  });
  assert.equal(JSON.parse(readDisc.result.contents[0].text).registry.id, 'cl.blandskron/kronregistry');

  const readComp = await server.handleMessage({
    jsonrpc: '2.0',
    id: 204,
    method: 'resources/read',
    params: { uri: 'kronregistry://components/cl.blandskron/kroniam' },
  });
  assert.equal(JSON.parse(readComp.result.contents[0].text).versioning.latestStable, '1.1.0');

  const readMissing = await server.handleMessage({
    jsonrpc: '2.0',
    id: 205,
    method: 'resources/read',
    params: { uri: 'kronregistry://components/org.example/missing' },
  });
  assert.equal(readMissing.error.code, -32002);

  const listRes = await server.handleMessage({ jsonrpc: '2.0', id: 3, method: 'tools/list' });
  const toolNames = listRes.result.tools.map((t) => t.name);
  assert.deepEqual(toolNames, [
    'search_components',
    'get_component',
    'list_capabilities',
    'resolve_stack',
    'list_blueprints',
    'resolve_capabilities',
  ]);
  for (const tool of listRes.result.tools) {
    assert.equal(tool.annotations.readOnlyHint, true);
    assert.equal(tool.annotations.destructiveHint, false);
    assert.equal(tool.annotations.idempotentHint, true);
    assert.equal(tool.annotations.openWorldHint, false);
    assert.ok(tool.outputSchema, `Expected outputSchema on MCP tool ${tool.name} under 2025-11-25`);
  }

  // 1. search_components
  const searchRes = await server.handleMessage({
    jsonrpc: '2.0',
    id: 4,
    method: 'tools/call',
    params: {
      name: 'search_components',
      arguments: { capability: 'identity.oidc.provider', installable: true },
    },
  });
  assert.equal(searchRes.result.structuredContent.total, 2);
  assert.deepEqual(
    searchRes.result.structuredContent.matches.map((m) => m.id).sort(),
    ['cl.blandskron/kroniam', 'org.keycloak/keycloak'],
  );

  // 2. get_component (full + progressive views + missing)
  const getRes = await server.handleMessage({
    jsonrpc: '2.0',
    id: 5,
    method: 'tools/call',
    params: { name: 'get_component', arguments: { id: 'cl.blandskron/agnara' } },
  });
  assert.equal(getRes.result.structuredContent.versioning.latestStable, '1.0.4');
  assert.equal(getRes.result.content[0].text.includes('\n  '), false, 'MCP JSON text must be minified');

  const installViewRes = await server.handleMessage({
    jsonrpc: '2.0',
    id: 501,
    method: 'tools/call',
    params: { name: 'get_component', arguments: { id: 'cl.blandskron/agnara', view: 'install' } },
  });
  assert.equal(installViewRes.result.structuredContent.id, 'cl.blandskron/agnara');
  assert.match(installViewRes.result.structuredContent.primaryPackage.digest, /^sha256:[a-f0-9]{64}$/);
  assert.ok(
    installViewRes.result.content[0].text.length < getRes.result.content[0].text.length * 0.25,
    'install view must save >75% bytes vs full manifest',
  );

  const compactViewRes = await server.handleMessage({
    jsonrpc: '2.0',
    id: 502,
    method: 'tools/call',
    params: { name: 'get_component', arguments: { id: 'cl.blandskron/kroniam', view: 'compact' } },
  });
  assert.equal(compactViewRes.result.structuredContent.hasDigest, true);

  const securityViewRes = await server.handleMessage({
    jsonrpc: '2.0',
    id: 503,
    method: 'tools/call',
    params: { name: 'get_component', arguments: { id: 'cl.blandskron/kroniam', view: 'security' } },
  });
  assert.equal(securityViewRes.result.structuredContent.license, 'Apache-2.0');

  const missingRes = await server.handleMessage({
    jsonrpc: '2.0',
    id: 6,
    method: 'tools/call',
    params: { name: 'get_component', arguments: { id: 'org.example/does-not-exist' } },
  });
  assert.equal(missingRes.result.isError, true);

  // 3. list_capabilities (full + compact)
  const capRes = await server.handleMessage({
    jsonrpc: '2.0',
    id: 7,
    method: 'tools/call',
    params: { name: 'list_capabilities', arguments: { domain: 'knowledge-retrieval' } },
  });
  assert.ok(capRes.result.structuredContent.count >= 5);

  const capCompactRes = await server.handleMessage({
    jsonrpc: '2.0',
    id: 701,
    method: 'tools/call',
    params: { name: 'list_capabilities', arguments: { view: 'compact' } },
  });
  assert.equal(capCompactRes.result.structuredContent.count, 41);
  assert.ok(Array.isArray(capCompactRes.result.structuredContent.capabilities[0].components));
  assert.equal(typeof capCompactRes.result.structuredContent.capabilities[0].components[0], 'string');

  // 4. resolve_stack
  const resolveRes = await server.handleMessage({
    jsonrpc: '2.0',
    id: 8,
    method: 'tools/call',
    params: {
      name: 'resolve_stack',
      arguments: { components: ['cl.blandskron/kronrag'], includeOptional: true, strictInstallable: true },
    },
  });
  assert.equal(resolveRes.result.structuredContent.ok, true);
  assert.equal(resolveRes.result.structuredContent.installOrder.length, 2);

  // 5. list_blueprints (list + evaluate)
  const bpListRes = await server.handleMessage({
    jsonrpc: '2.0',
    id: 9,
    method: 'tools/call',
    params: { name: 'list_blueprints', arguments: {} },
  });
  assert.equal(bpListRes.result.structuredContent.blueprintCount, 11);

  const bpEvalRes = await server.handleMessage({
    jsonrpc: '2.0',
    id: 10,
    method: 'tools/call',
    params: {
      name: 'list_blueprints',
      arguments: { blueprintId: 'cl.blandskron/authenticated-rag-service', includeLockfile: true },
    },
  });
  assert.equal(bpEvalRes.result.structuredContent.ok, true);
  assert.match(bpEvalRes.result.structuredContent.lockfile.integrity, /^sha256:[a-f0-9]{64}$/);

  // 6. resolve_capabilities
  const capComposeRes = await server.handleMessage({
    jsonrpc: '2.0',
    id: 101,
    method: 'tools/call',
    params: {
      name: 'resolve_capabilities',
      arguments: {
        capabilities: ['identity.oidc.provider', 'storage.vector.search'],
        license: 'Apache-2.0',
        platform: 'linux/arm64',
      },
    },
  });
  assert.equal(capComposeRes.result.structuredContent.ok, true);
  assert.match(capComposeRes.result.structuredContent.lockfile.integrity, /^sha256:[a-f0-9]{64}$/);

  // Protocol error handling
  const parseErr = await server.handleRawLine('{invalid json');
  assert.equal(parseErr.error.code, -32700);

  const methodErr = await server.handleMessage({ jsonrpc: '2.0', id: 11, method: 'unknown/method' });
  assert.equal(methodErr.error.code, -32601);

  const invalidParams = await server.handleMessage({
    jsonrpc: '2.0',
    id: 12,
    method: 'tools/call',
    params: { name: 'get_component', arguments: { id: 'not-a-reverse-dns-id' } },
  });
  assert.equal(invalidParams.error.code, -32602);

  // Legacy MCP protocol (2024-11-05) omits structuredContent while returning valid JSON text
  const legacyServer = createMcpServer({ dataSource });
  const legacyInit = await legacyServer.handleMessage({
    jsonrpc: '2.0',
    id: 1,
    method: 'initialize',
    params: { protocolVersion: '2024-11-05' },
  });
  assert.equal(legacyInit.result.protocolVersion, '2024-11-05');
  const legacyCall = await legacyServer.handleMessage({
    jsonrpc: '2.0',
    id: 2,
    method: 'tools/call',
    params: { name: 'get_component', arguments: { id: 'cl.blandskron/kroniam', view: 'compact' } },
  });
  assert.equal(legacyCall.result.structuredContent, undefined);
  assert.equal(JSON.parse(legacyCall.result.content[0].text).id, 'cl.blandskron/kroniam');
  const legacyTools = await legacyServer.handleMessage({ jsonrpc: '2.0', id: 3, method: 'tools/list' });
  assert.equal(legacyTools.result.tools[0].outputSchema, undefined);
});

test('MCP stdio server process handles newline-delimited JSON-RPC over stdin/stdout', async () => {
  const child = spawn(process.execPath, [path.join(repoRoot, 'scripts', 'mcp-server.mjs')], {
    cwd: repoRoot,
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  const responses = [];
  let stderr = '';
  child.stderr.on('data', (chunk) => {
    stderr += chunk.toString('utf8');
  });

  const done = new Promise((resolve, reject) => {
    let buffer = '';
    child.stdout.on('data', (chunk) => {
      buffer += chunk.toString('utf8');
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        if (line.trim()) responses.push(JSON.parse(line));
      }
      if (responses.length >= 2) {
        child.stdin.end();
      }
    });
    child.on('error', reject);
    child.on('close', (code) => resolve(code));
  });

  child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} })}\n`);
  child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'search_components', arguments: { license: 'MIT' } } })}\n`);

  const exitCode = await done;
  assert.equal(exitCode, 0, stderr);
  assert.equal(responses.length, 2);
  assert.equal(responses[0].id, 1);
  assert.ok(
    responses[1].result.structuredContent.matches.some(
      (m) => m.id === 'cl.blandskron/krondesignsystem',
    ),
  );
  assert.ok(
    responses[1].result.structuredContent.matches.some((m) => m.id === 'com.ollama/ollama'),
  );
});

test('remote MCP data source serves static HTTP mirror safely and rejects non-HTTPS origins', async () => {
  assert.throws(() => createRemoteDataSource('http://untrusted.example.com/registry/'));
  assert.throws(() => createRemoteDataSource('file:///etc/passwd'));

  let requestCount = 0;
  const server = http.createServer(async (req, res) => {
    requestCount += 1;
    const rel = new URL(req.url ?? '/', 'http://127.0.0.1').pathname.replace(/^\/+/, '');
    try {
      const data = await fs.readFile(path.join(repoRoot, rel));
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(data);
    } catch {
      res.writeHead(404);
      res.end('Not Found');
    }
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();

  try {
    const remoteSource = createRemoteDataSource(`http://127.0.0.1:${port}/`);
    const mcp = createMcpServer({ dataSource: remoteSource });
    const res = await mcp.handleMessage({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name: 'resolve_stack', arguments: { components: ['cl.blandskron/kronmcp'] } },
    });
    assert.equal(res.result.structuredContent.ok, true);
    assert.deepEqual(
      res.result.structuredContent.installOrder.map((i) => i.id),
      ['cl.blandskron/agnara', 'cl.blandskron/kronmcp'],
    );
    assert.ok(
      requestCount <= 4,
      `Expected lazy BFS remote resolution (<= 4 HTTP requests), got ${requestCount}`,
    );
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('MCP Registry server.json manifest conforms to expected metadata contract', async () => {
  const serverJson = await readJson(path.join(repoRoot, 'server.json'));
  const pkg = await readJson(path.join(repoRoot, 'package.json'));
  const openapi = await readJson(path.join(repoRoot, 'api', 'v1', 'openapi.json'));
  assert.equal(serverJson.name, 'io.github.Blandskron/kronregistry');
  assert.equal(serverJson.version, pkg.version);
  assert.equal(openapi.info.version, pkg.version);
  assert.equal(serverJson.packages[0].identifier, `ghcr.io/blandskron/kronregistry:${pkg.version}`);
  assert.equal(serverJson.packages[1].registryType, 'npm');
  assert.equal(serverJson.packages[1].identifier, pkg.name);
  assert.equal(serverJson.packages[1].version, pkg.version);
  assert.equal(serverJson.packages[1].transport.type, 'stdio');
  assert.ok(serverJson.description.length <= 100, 'MCP Registry schema caps description at 100 chars');
  assert.equal(pkg.mcpName, serverJson.name);
  assert.equal(pkg.bin['kronregistry-mcp'], 'scripts/mcp-server.mjs');
  assert.equal(serverJson.packages[0].transport.type, 'stdio');
  assert.equal(serverJson._meta['cl.blandskron/kronregistry'].readOnly, true);
});

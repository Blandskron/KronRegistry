FROM node:24-alpine

LABEL org.opencontainers.image.title="KronRegistry MCP Server" \
      org.opencontainers.image.description="Read-only MCP server and static infrastructure component registry (KronRegistry)" \
      org.opencontainers.image.url="https://blandskron.github.io/KronRegistry/" \
      org.opencontainers.image.source="https://github.com/Blandskron/KronRegistry" \
      org.opencontainers.image.licenses="Apache-2.0" \
      io.modelcontextprotocol.server.name="io.github.Blandskron/kronregistry"

WORKDIR /app

COPY --chown=node:node package.json server.json .nojekyll llms.txt index.html LICENSE NOTICE README.md ./
COPY --chown=node:node .well-known ./.well-known
COPY --chown=node:node api ./api
COPY --chown=node:node catalog ./catalog
COPY --chown=node:node examples ./examples
COPY --chown=node:node portal ./portal
COPY --chown=node:node registry ./registry
COPY --chown=node:node schemas ./schemas
COPY --chown=node:node scripts ./scripts
COPY --chown=node:node skills ./skills
COPY --chown=node:node src ./src
COPY --chown=node:node types ./types

USER node

ENTRYPOINT ["node", "scripts/mcp-server.mjs"]

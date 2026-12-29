# Standard MCP stdio container image (used by Glama.ai & Docker MCP clients)
# Note: Apify Actor builds use `apify/Dockerfile` referenced in `.actor/actor.json`
FROM node:20-alpine
WORKDIR /app
COPY package.json ./
COPY bin ./bin
COPY src ./src
COPY skills ./skills
ENTRYPOINT ["node", "/app/bin/sweep-mcp.mjs"]

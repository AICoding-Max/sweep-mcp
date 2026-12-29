# Build from repository root (`sweep_mcp_skill/`):
# Apify Store Actor Dockerfile (80/20 Pay-Per-Result Monetization Ready)
FROM apify/actor-node:20

COPY apify/package.json ./
RUN npm install --omit=dev --audit=false --fund=false

COPY src ./src
COPY apify/main.mjs ./main.mjs
COPY apify/.actor ./.actor

CMD ["npm", "start"]

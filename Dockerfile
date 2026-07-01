# syntax=docker/dockerfile:1
FROM node:20-alpine

ENV NODE_ENV=production
WORKDIR /app

# Install dependencies first for better layer caching.
COPY package.json ./
RUN npm install --omit=dev

# Application source.
COPY src ./src
COPY public ./public

# Cache lives in /data (configured in src/config.js); declared as a volume so
# data survives container restarts.
VOLUME ["/data"]

EXPOSE 8080

# Run as the unprivileged node user; ensure /data is writable.
RUN mkdir -p /data/cache && chown -R node:node /data
USER node

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8080/healthz || exit 1

CMD ["node", "src/index.js"]

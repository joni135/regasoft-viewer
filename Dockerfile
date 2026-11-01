# syntax=docker/dockerfile:1
FROM node:26-alpine

ENV NODE_ENV=production
WORKDIR /app

# Abhängigkeiten zuerst installieren (besseres Layer-Caching). `npm ci` nutzt
# exakt die Versionen aus package-lock.json – reproduzierbare Builds.
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# Anwendungs-Quellcode und statische Assets.
COPY src ./src
COPY public ./public

# Der Cache liegt unter /data (konfiguriert in src/config.js); als Volume
# deklariert, damit die Daten Container-Neustarts überleben.
VOLUME ["/data"]

EXPOSE 8080

# Als unprivilegierter node-User laufen; /data muss beschreibbar sein.
RUN mkdir -p /data/cache && chown -R node:node /data
USER node

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8080/healthz || exit 1

CMD ["node", "src/index.js"]

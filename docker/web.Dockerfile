# syntax=docker/dockerfile:1.7
# Contexte de build : racine du dépôt.
ARG NODE_IMAGE=node:26-alpine
ARG CADDY_IMAGE=caddy:2.11.9-alpine

FROM ${NODE_IMAGE} AS base
ENV CI=true HUSKY=0
RUN npm install -g pnpm@11.1.2
WORKDIR /app

FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/config/package.json packages/config/
COPY packages/api-client/package.json packages/api-client/
RUN --mount=type=cache,id=pnpm-store,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile

# --- Développement : serveur Vite, code monté en volume ---
FROM deps AS dev
COPY packages/config packages/config
COPY apps/web apps/web
CMD ["pnpm", "--filter", "@salissa/web", "dev"]

FROM dev AS build
RUN pnpm --filter @salissa/web build

# --- Exécution : fichiers statiques servis par Caddy, sans root ---
FROM ${CADDY_IMAGE} AS runtime
ENV XDG_CONFIG_HOME=/tmp/caddy-config XDG_DATA_HOME=/tmp/caddy-data
COPY docker/web.Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/apps/web/dist /srv
USER 1000:1000
EXPOSE 8080
HEALTHCHECK --interval=15s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/healthz || exit 1
CMD ["caddy", "run", "--config", "/etc/caddy/Caddyfile", "--adapter", "caddyfile"]

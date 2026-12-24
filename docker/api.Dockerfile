# syntax=docker/dockerfile:1.7
# Contexte de build : racine du dépôt.
ARG NODE_IMAGE=node:26-alpine

FROM ${NODE_IMAGE} AS base
ENV CI=true HUSKY=0
RUN npm install -g pnpm@11.1.2
WORKDIR /app

# --- Dépendances (couche mise en cache tant que les manifestes ne changent pas) ---
FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/config/package.json packages/config/
COPY packages/api-client/package.json packages/api-client/
RUN --mount=type=cache,id=pnpm-store,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile

# --- Développement : le code est monté en volume par compose.yaml ---
FROM deps AS dev
ENV NODE_ENV=development
COPY packages/config packages/config
COPY apps/api apps/api
CMD ["pnpm", "--filter", "@salissa/api", "dev"]

# --- Build ---
FROM dev AS build
RUN pnpm --filter @salissa/api build \
 && pnpm --filter @salissa/api deploy --legacy --prod /out

# --- Migrations : tâche dédiée, jamais lancée par les répliques de l'API ---
FROM build AS migrate
ENV NODE_ENV=production
WORKDIR /app/apps/api
CMD ["pnpm", "exec", "prisma", "migrate", "deploy"]

# --- Exécution ---
FROM ${NODE_IMAGE} AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=node:node /out /app
USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=3s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/health/live').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "dist/main.js"]

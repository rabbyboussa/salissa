# Salissa

Application web (PWA) qui aide les personnes atteintes de maladies chroniques à suivre leur
traitement, obtenir leurs médicaments et rester entourées de leurs proches.

> Statut : **phase 0 (socle)**. Aucune fonctionnalité métier n'est encore développée.
> Le cahier des charges est dans [`PROMPT_SALISSA.md`](PROMPT_SALISSA.md), les règles de travail dans [`AGENTS.md`](AGENTS.md).

## Démarrer

Prérequis : Docker (avec Compose). Pour travailler hors Docker : Node ≥ 24 (`.nvmrc` : 26, LTS) et pnpm 11.

```bash
docker compose up --build
```

| Service                     | URL                                |
| --------------------------- | ---------------------------------- |
| Application web             | http://localhost:5173              |
| API (santé)                 | http://localhost:3000/health/ready |
| Documentation OpenAPI (dev) | http://localhost:3000/api/docs     |
| E-mails capturés (Mailpit)  | http://localhost:8025              |

Aucune variable à définir : les valeurs de développement sont dans `compose.yaml`.
Après un changement de dépendances : `docker compose build && docker compose down -v`.

## Vérifications

```bash
pnpm install
pnpm lint && pnpm typecheck && pnpm test && pnpm build
```

`pnpm build` inclut le contrôle du budget JavaScript (< 200 Ko compressé).

## Structure

```
apps/api         API NestJS + worker BullMQ (Prisma, PostgreSQL, Redis)
apps/web         PWA Vue 3
packages/config  ESLint et tsconfig partagés
packages/api-client  client TypeScript (généré depuis OpenAPI dès la phase 1)
docker/          Dockerfiles, Caddyfile
docs/            architecture, ADR, exploitation, conformité
scripts/         sauvegarde et restauration PostgreSQL
```

## Documentation

- [Architecture](docs/architecture.md) et [décisions (ADR)](docs/adr/)
- [Exploitation](docs/exploitation.md) : déploiement, sauvegarde, restauration
- [Points de conformité à faire valider](docs/conformite.md)

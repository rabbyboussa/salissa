# ADR 0001 : monorepo pnpm et monolithe modulaire

- **Statut** : accepté
- **Contexte** : petite équipe, un seul produit, besoin de partager types et configuration entre API et front.
- **Décision** : un monorepo pnpm (`apps/*`, `packages/*`) et un monolithe modulaire NestJS. Un module n'accède pas aux tables d'un autre : il passe par son service ou par un événement.
- **Conséquences** : un seul déploiement, des tests plus simples. Si un module devait être extrait plus tard, la frontière existe déjà.
- **Notes** : pnpm 11 exige d'autoriser explicitement les scripts d'installation (`allowBuilds` dans `pnpm-workspace.yaml`) ; seuls Prisma, SWC, msgpackr-extract et vue-demi sont autorisés. `pnpm deploy` utilise `--legacy` dans le Dockerfile de l'API.

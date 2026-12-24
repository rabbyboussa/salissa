# ADR 0002 : Prisma 7 avec PostgreSQL

- **Statut** : accepté
- **Décision** : Prisma pour l'ORM et les migrations, avec l'adaptateur `@prisma/adapter-pg`. Les contraintes que Prisma n'exprime pas (`CHECK`, index partiels, contraintes d'exclusion) s'écrivent en SQL explicite dans les fichiers de migration.
- **Versions** : `prisma` et `@prisma/client` sont figés à **7.10.1**. Au moment de la phase 0, `prisma@latest` est 8.0.1 alors que `@prisma/client@latest` est 7.10.1 : on garde deux paquets de même version plutôt qu'un mélange. À réévaluer quand le client 8 sera publié.
- **Client généré** : `apps/api/src/generated/prisma` (ignoré par git, régénéré par `prisma generate`).
- **Migrations** : exécutées par une tâche dédiée (`migrate` dans Compose), jamais par les répliques de l'API.
- **Sécurité** : deux dépendances transitives de la CLI Prisma (`effect`, `mysql2`) avaient des avis de sécurité ; elles sont relevées via `overrides` dans `pnpm-workspace.yaml`, à retirer quand Prisma les corrigera.

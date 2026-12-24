# Architecture

Monolithe modulaire dans un monorepo pnpm. Pas de microservices.

```mermaid
flowchart LR
  U[Navigateur / PWA] -->|HTTPS| C[Caddy]
  C -->|/api, /health| A[API NestJS]
  C -->|autres chemins| W[web : fichiers statiques]
  A --> P[(PostgreSQL)]
  A --> R[(Redis)]
  K[Worker BullMQ] --> P
  K --> R
  A -.->|interfaces + simulés| X[SMS, Push, Paiement, Stockage, Livraison]
  K -.-> X
```

- **Même origine** : Caddy sert le front et `/api` sous le même domaine, ce qui permet des cookies `HttpOnly`/`SameSite` sans CORS.
- **API et worker** partagent la même base de code et la même image ; seul le point d'entrée change (`main.ts` / `worker.ts`).
- **Prestataires externes** : interfaces dans `apps/api/src/infrastructure/providers/`. Seules des implémentations simulées existent ; la configuration refuse de démarrer en production avec l'une d'elles.
- **Santé** : `/health/live` (le processus répond) et `/health/ready` (base et Redis répondent), hors du préfixe `/api/v1`.
- **Erreurs** : toutes en `application/problem+json` avec un `code` stable et un `requestId`.
- **Journaux** : JSON (pino), identifiant de requête, chemin sans query string, `authorization` et `cookie` masqués.

## État de la phase 0

Schéma Prisma minimal (table technique `app_meta`). Le modèle de données complet et son diagramme ER (Mermaid) seront ajoutés dans `docs/` au fil des phases, à mesure que les tables sont créées.

## Tâches de fond

File BullMQ `system` avec une tâche `heartbeat` récurrente (preuve que le worker consomme). Les files métier (rappels, SMS, escalades, PDF, réconciliation) arrivent avec leurs phases ; elles devront être idempotentes, avec nouvelles tentatives à délai exponentiel (déjà réglé par défaut dans `QueueModule`).

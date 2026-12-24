# ADR 0005 : stockage compatible S3

- **Statut** : accepté pour le développement ; choix de production à confirmer
- **Contexte** : MinIO n'est plus activement maintenu. Alternatives examinées : Garage (maintenu, mais image sans shell et initialisation de la topologie manuelle, peu adaptée à « un seul `docker compose up` ») et SeaweedFS (version 4.59 publiée le 21/12/2026, S3 intégré, démarrage en une commande).
- **Décision** : SeaweedFS 4.59 en développement. Le code n'en dépend que via l'interface `StorageProvider` (protocole S3).
- **À faire en phase 5** : création du bucket, clés d'accès, URL signées de courte durée. En production, le choix du stockage (auto-hébergé ou service géré) dépend de l'hébergeur : voir `docs/conformite.md`.

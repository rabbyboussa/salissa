# ADR 0004 : même origine pour le web et l'API

- **Statut** : accepté
- **Décision** : en production, Caddy sert le front et l'API sous un même domaine (`/api/*` vers l'API). En développement, le serveur Vite proxifie `/api` et `/health`.
- **Pourquoi** : les jetons vivent dans des cookies `HttpOnly`/`Secure`/`SameSite` (jamais dans `localStorage`) avec protection CSRF. La même origine évite les cookies tiers et réduit la surface CORS.
- **Conséquence** : le front appelle toujours des chemins relatifs (`/api/v1/...`). Le service worker n'intercepte jamais `/api` ni `/health`.

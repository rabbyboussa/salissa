# AGENTS.md : règles de travail sur Salissa

Salissa aide des personnes atteintes de maladies chroniques à suivre leur traitement, obtenir leurs
médicaments et rester entourées de leurs proches. Le cahier des charges complet est dans
`PROMPT_SALISSA.md` : en cas de doute, il fait foi. Ce fichier en résume les règles non négociables.

## Façon de travailler

- **Une phase à la fois** (tableau de la section 12 du prompt), puis arrêt et attente de validation.
- Début de phase : plan court (fichiers, modèle de données, points à trancher).
- Code complet : pas de `TODO`, de fonction vide ni de « reste du code ici ».
- Avant de déclarer une phase terminée : `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`. Rapporter les résultats réels, échecs compris.
- Ne jamais inventer l'API d'un prestataire ni l'existence d'un paquet : lire la documentation officielle, sinon utiliser l'adaptateur simulé et le dire.
- Versions : dernières stables (Node LTS), vérifiées sur les registres, figées (lockfile, images Docker).
- Question à poser dès qu'une ambiguïté touche à la **sécurité, l'argent ou la santé**. Sinon, option la plus simple, signalée.
- Commits : Conventional Commits.

## Garde-fous de santé (non négociables)

- Salissa accompagne ; elle ne diagnostique pas, ne prescrit pas, ne modifie jamais une dose.
- Aucune recommandation de dose, de rattrapage, d'interaction ou de seuil médical. En cas d'oubli : « Suivez la consigne de votre médecin ou contactez votre pharmacien. »
- Les seuils personnels sont saisis tels que donnés par le médecin ; l'application n'en propose ni n'en calcule.
- Aucun conseil médical généré par IA pour les utilisateurs.
- Absence de confirmation ≠ oubli : écrire « prise non confirmée » aux proches.
- Notifications écran verrouillé et SMS : toujours neutres (« C'est l'heure de votre rappel Salissa »).
- Les contenus de santé publiés exigent un professionnel identifié, une source et une date de révision. Les fiches d'exemple sont marquées « contenu d'exemple non validé » et non publiables en production.

## Architecture

- Monolithe modulaire, monorepo pnpm : `apps/api` (NestJS), `apps/web` (Vue 3 PWA), `packages/config`, `packages/api-client`.
- Un module n'accède pas aux tables d'un autre : il passe par son service ou par un événement (outbox pour les événements critiques).
- Prestataires externes derrière des interfaces (`PaymentProvider`, `SmsProvider`, `PushProvider`, `StorageProvider`, `DeliveryProvider`) avec une implémentation simulée. **L'API refuse de démarrer en production avec une implémentation simulée.**
- API : `/api/v1`, OpenAPI, erreurs `application/problem+json` avec code stable, DTO validés (`whitelist`, `forbidNonWhitelisted`, `transform`), jamais d'entité brute en réponse. TypeScript `strict`, `any` interdit.
- Tâches de fond : BullMQ + Redis, idempotentes, nouvelles tentatives à délai exponentiel.
- Front : Vue 3 `<script setup lang="ts">`, Pinia (état d'interface, session), TanStack Query (données serveur), VeeValidate + Zod, vue-i18n (aucun texte en dur), Tailwind avec tokens, Reka UI.
- Budget : JavaScript initial < 200 Ko compressé, LCP < 2,5 s sur Android d'entrée de gamme en 3G (le contrôle est dans `pnpm build`).

## Données

- PostgreSQL, UUID, `snake_case` en base, `created_at`/`updated_at` partout, `timestamptz` en UTC.
- Horaires de prise : heure locale + fuseau du patient. Montants : entiers dans la plus petite unité (XAF, sans décimales), jamais de flottant, toujours calculés côté serveur.
- Contraintes en base (clés étrangères, `CHECK`, unicité, index). Transactions et verrous pour stock, paiements, statuts. Pagination par curseur.

## Sécurité et vie privée

- Argon2id (mots de passe, PIN). Jetons dans des cookies `HttpOnly`/`Secure`/`SameSite` + CSRF, jamais dans `localStorage`.
- Autorisation à deux niveaux : rôle **et** droit sur la ressource précise, refus par défaut.
- Aucune donnée de santé, aucun numéro complet, code ou jeton dans les logs, URL ou outils de suivi d'erreurs.
- Journal d'audit en ajout seul pour tout accès tiers aux données de santé.
- Ordonnances : stockage privé, URL signées courtes, contrôle du type réel, EXIF supprimé.
- `docs/conformite.md` liste ce qu'un juriste doit valider ; **ne jamais affirmer que l'application est conforme**.

## Accessibilité et design

- WCAG 2.2 AA, renforcé : texte ≥ 18 px, contraste ≥ 7:1 (texte principal), cibles ≥ 48 px (≥ 64 px pour l'action principale du patient), une action principale par écran, icône toujours accompagnée d'un texte, jamais d'information par la couleur seule.
- Phrases courtes, mots du quotidien. Erreurs : ce qui s'est passé + quoi faire, saisie conservée.
- Mobile d'abord (320 px → grands écrans). Chaque écran gère : chargement, vide, erreur, hors connexion, succès.
- Rouge réservé aux urgences et aux erreurs.

## Commandes

```
docker compose up        # tout lancer (web :5173, api :3000, mailpit :8025)
pnpm lint | typecheck | test | build
pnpm --filter @salissa/api prisma:migrate:dev   # créer une migration (base locale joignable)
```

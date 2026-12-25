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

## Comptes de démonstration et SMS simulé

Tant qu'aucun prestataire SMS n'est branché, les SMS sont simulés : le dernier code envoyé à un numéro se lit
sur `GET /api/v1/dev/last-sms?phone=…` (inexistant en production, où l'API refuse de démarrer avec un SMS simulé).

```bash
pnpm --filter @salissa/api build && pnpm --filter @salissa/api seed   # comptes fictifs, refusé en production
```

À lancer depuis la racine, avec les variables de `compose.yaml` pointant vers une base joignable (ou dans le conteneur `api`).
Six comptes fictifs (`06 000 00 01` à `06 000 00 06` : patient, deux aidants, pharmacien, livreur, administrateur),
mot de passe commun affiché par la commande. Pharmacien et administrateur configurent leur second facteur à la
première connexion.

## Tester les traitements et les rappels

Avec les comptes de démonstration (patient : `06 000 00 01`) : ajouter un médicament depuis « Traitement », l'heure
choisie dans quelques minutes fait apparaître la carte « C'est l'heure » sur l'accueil. Les rappels viennent du worker
(`pnpm --filter @salissa/api start:worker`) ; sans lui, rien n'est envoyé. Web Push : `PUSH_PROVIDER=webpush` avec
une paire de clés VAPID (voir `.env.example`) ; par défaut les envois sont simulés. Test de bout en bout du hors
connexion : `E2E_BASE_URL=http://localhost:5173 pnpm --filter @salissa/web test:e2e intakes --workers=1`.

## Tester les proches et l'aide

`pnpm --filter @salissa/api seed` relie Awa (patiente `06 000 00 01`) à Brice (`06 000 00 02`, proche n° 1) puis Carine
(`06 000 00 03`, n° 2). Connectez-vous avec Awa dans un navigateur et avec Brice dans un autre (ou une fenêtre privée) :
depuis Awa, le bouton « J'ai besoin d'aide » prévient Brice ; Carine l'est après 10 minutes sans réponse (worker lancé).
Les numéros d'urgence affichés viennent de `EMERGENCY_NUMBERS` (vide par défaut, voir `.env.example`). Test de bout en
bout : `E2E_BASE_URL=http://localhost:5173 pnpm --filter @salissa/web test:e2e care --workers=1`.

## Tester le suivi

Après `pnpm --filter @salissa/api seed` : connectez-vous avec Awa (`06 000 00 01`) puis ouvrez « Ma santé » (mesures,
rendez-vous, conseils, rapport PDF, carte d'urgence). Brice (`06 000 00 02`) voit ses mesures et ses rendez-vous depuis
« Voir » ; Hélène, éditrice santé (`06 000 00 07`), gère les fiches conseils (`/editeur/conseils`). Les fiches fournies
sont des exemples non validés, visibles seulement hors production. Le mode simplifié s'active dans « Mon compte ».
Test de bout en bout : `E2E_BASE_URL=http://localhost:5173 pnpm --filter @salissa/web test:e2e follow --workers=1`.

## Tester la pharmacie

Après `pnpm --filter @salissa/api seed`, une pharmacie fictive validée existe, avec un stock d'exemple. Les comptes
pharmacien (`06 000 00 04`) et administrateur (`06 000 00 06`) exigent la **double authentification** : à la première
connexion, scannez le QR code avec une application d'authentification, puis saisissez le code.

1. **Patient** (Awa, `06 000 00 01`) : « Ma santé » → « Commander mes médicaments » → choisir la pharmacie, joindre une
   photo (n'importe quelle image : c'est une démonstration), « Envoyer à la pharmacie ».
2. **Pharmacien** : « Commandes » → ouvrir la commande → « Commencer l'examen » → ouvrir la photo → établir le devis
   (une ligne « équivalent » demande l'accord du patient) → « Envoyer le devis ».
3. **Patient** : ouvrir la commande, lire le devis, accepter (retrait ou livraison). La commande passe à « En attente de
   paiement » : le paiement arrive en phase 6.

L'administrateur gère `/admin/pharmacies` (validation, rattachement d'un pharmacien) et la liste des médicaments non
livrables (la morphine y figure à titre d'exemple). Le worker doit tourner : il fait expirer les devis et efface les
ordonnances. Test de bout en bout côté patient :
`E2E_BASE_URL=http://localhost:5173 pnpm --filter @salissa/web test:e2e orders --workers=1`.

## Vérifications

```bash
pnpm install
pnpm lint && pnpm typecheck && pnpm test && pnpm build
```

`pnpm build` inclut le contrôle du budget JavaScript (< 200 Ko compressé).

Les tests d'intégration de l'API démarrent PostgreSQL et Redis jetables (Testcontainers : Docker requis).
Les parcours d'authentification de bout en bout (Playwright) ont besoin de la pile lancée, sur l'origine
autorisée par l'API ; sans `E2E_BASE_URL` ils sont ignorés :

```bash
docker compose up -d --wait
E2E_BASE_URL=http://localhost:5173 pnpm --filter @salissa/web test:e2e auth
```

## Structure

```
apps/api         API NestJS + worker BullMQ (Prisma, PostgreSQL, Redis)
apps/web         PWA Vue 3
packages/config  ESLint et tsconfig partagés
packages/api-client  squelette ; la génération depuis OpenAPI n'est pas faite (le web a son client dans src/shared/api)
docker/          Dockerfiles, Caddyfile
docs/            architecture, ADR, exploitation, conformité
scripts/         sauvegarde et restauration PostgreSQL
```

## Documentation

- [Architecture](docs/architecture.md) et [décisions (ADR)](docs/adr/)
- [Exploitation](docs/exploitation.md) : déploiement, sauvegarde, restauration
- [Points de conformité à faire valider](docs/conformite.md)

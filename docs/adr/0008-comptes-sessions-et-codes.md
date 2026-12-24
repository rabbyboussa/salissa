# ADR 0008 : comptes, sessions et codes (phase 1)

- **Statut** : accepté
- **Contexte** : les patients ont souvent un téléphone partagé ou prêté, une connexion lente et peu d'habitude des mots de passe. Les données de santé exigent malgré tout une authentification sérieuse.

## Décisions

1. **Identifiant = numéro de téléphone**, validé côté serveur (E.164). Le numéro est stocké **chiffré** (AES-256-GCM, identifiant de clé pour la rotation) et retrouvé par un **index aveugle** (HMAC-SHA-256). La base ne contient jamais le numéro en clair. Le format congolais (+242, 9 chiffres) est à confirmer ; il est isolé dans `apps/api/src/common/phone.ts`.
2. **Secrets** : mot de passe ou **PIN à 6 chiffres**, hachés en Argon2id **avec poivre** (HMAC côté serveur avant hachage). Un PIN a peu d'entropie : le poivre empêche de le retrouver par force brute à partir d'une fuite de la seule base. PIN évidents (suites, répétitions, motifs) refusés.
3. **Le PIN ne vaut que sur un appareil déjà vérifié par SMS.** Un cookie d'appareil (`salissa_dev`, HttpOnly) est posé après une vérification SMS réussie ; sans lui, la connexion par PIN est refusée (`pin_device_not_verified`) et l'on propose le code SMS. Conséquence assumée : sur un téléphone partagé, chaque navigateur a sa propre confiance, et vider les cookies la retire.
4. **Code SMS** : 6 chiffres, valable 10 minutes, 5 essais, renvoi après 60 secondes, limites par numéro, par IP et par appareil. Les réponses ne révèlent pas si un numéro a un compte (sauf après preuve de possession du numéro).
5. **Jetons** : accès 15 min (JWT HS256, ne porte que l'identifiant de session ; la session est relue en base à chaque requête, donc révocable immédiatement) et rafraîchissement **à rotation** avec détection de rejeu (un jeton déjà utilisé révoque la session). Tout est dans des cookies `HttpOnly`/`Secure`/`SameSite`, jamais dans `localStorage`. CSRF par double soumission **et** contrôle de l'en-tête `Origin`.
6. **Durée des sessions** : patients et aidants 30 jours glissants ; rôles privilégiés (pharmacien, administrateur) **12 h absolues**.
7. **Double authentification** des rôles privilégiés : TOTP + codes de secours à usage unique (ADR 0006). Tant que le second facteur n'est pas validé, la session est **limitée** (`mfaPending`) : seuls l'inscription au TOTP, `/me` et la déconnexion répondent.
8. **Consentements** : table en **ajout seul** (un trigger bloque toute modification) ; la valeur en vigueur est la ligne la plus récente. Le consentement aux données de santé est obligatoire et se retire seulement par la suppression du compte ; notifications et partage avec les proches se changent à tout moment.
9. **Inscription assistée** : un aidant crée un compte `PENDING_CONFIRMATION` ; le code SMS part vers le téléphone **du patient**, qui active lui-même le compte et choisit son secret. L'aidant n'apprend jamais le code ni le secret. Le lien aidant ↔ patient (`care_relationships`) arrive en phase 3, avec le consentement de partage.
10. **Refus par défaut** : trois gardes globales dans l'ordre limitation de débit → CSRF → authentification. Une route est fermée sauf `@Public()` ; le rôle se déclare avec `@Roles()`. Le droit sur la ressource précise s'ajoutera avec chaque module.

## Conséquences et limites

- Tant que le SMS est simulé, un point d'accès de développement (`/api/v1/dev/last-sms`) permet de lire le dernier SMS ; il n'est pas enregistré en production, et l'API refuse de démarrer en production avec un SMS simulé (ADR 0007).
- Les parcours « code PIN oublié » et « numéro changé » passent aujourd'hui par un code SMS ; un parcours de récupération pour numéro perdu reste à définir (identité, support).
- Rien de tout cela n'est une validation juridique : voir `docs/conformite.md`.

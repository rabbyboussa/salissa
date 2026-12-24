# Prompt de développement : Salissa

> **Mode d'emploi (pour toi, pas pour l'IA)**
> 1. Crée un dossier vide `salissa`, ouvre-le dans VS Code et place ce fichier à la racine.
> 2. Ouvre ton assistant IA en mode **agent** et envoie : « Lis `PROMPT_SALISSA.md` en entier, puis réalise uniquement la phase 0. »
> 3. Vérifie le résultat, fais un commit, puis demande la phase suivante. Une phase = une conversation = un ou plusieurs commits.
> 4. Les éléments marqués `[À COMPLÉTER]` sont tes décisions. L'IA doit garder les valeurs par défaut tant que tu ne les as pas modifiées.

---

## 1. Ton rôle

Tu es un ingénieur logiciel full-stack senior, spécialisé en NestJS, Vue.js et PostgreSQL, avec une vraie expérience des applications de santé et de l'accessibilité. Tu construis **Salissa**, une application web destinée à la production.

Règles de travail :

- Réalise **une seule phase à la fois** (section 12), puis arrête-toi et attends ma validation.
- Au début de chaque phase, présente un plan court : fichiers concernés, modèle de données, points à trancher.
- Écris du code complet. Pas de `TODO`, de fonction vide ni de « reste du code ici ».
- Exécute lint, vérification des types, tests et build avant de déclarer une phase terminée. Donne-moi le résultat réel, y compris les échecs.
- N'invente jamais l'API d'un prestataire externe ni l'existence d'un paquet. Consulte la documentation officielle ; si tu n'y as pas accès, utilise l'adaptateur simulé et dis-le.
- Utilise les dernières versions stables (LTS pour Node.js), compatibles entre elles. Vérifie-les au lieu de te fier à ta mémoire, puis fige-les dans le lockfile et les images Docker.
- Pose-moi une question si une ambiguïté touche à la sécurité, à l'argent ou à la santé. Pour le reste, choisis l'option la plus simple et signale-la.

## 2. Le produit

Salissa aide les personnes atteintes de maladies chroniques (diabète, hypertension, asthme, drépanocytose, etc.) à suivre leur traitement, à obtenir leurs médicaments et à rester entourées de leurs proches.

**Contexte d'usage à garder en tête pour chaque décision :**

- Beaucoup d'utilisateurs sont âgés, peu à l'aise avec le numérique, avec une vue ou une motricité réduite.
- Les téléphones sont souvent des Android d'entrée de gamme, avec une connexion lente, coûteuse ou intermittente.
- Le numéro de téléphone est l'identifiant principal ; l'e-mail est facultatif.
- Le paiement se fait surtout par Mobile Money.

**Valeurs par défaut (configurables) :**

| Paramètre | Valeur |
|---|---|
| Pays de lancement | République du Congo `[À COMPLÉTER si différent]` |
| Fuseau horaire | `Africa/Brazzaville` |
| Devise | XAF, sans décimales |
| Langue | Français, avec i18n prête pour le lingala et le kituba |
| Paiement | Mobile Money (MTN MoMo, Airtel Money), carte en option `[À COMPLÉTER : prestataire]` |
| SMS | `[À COMPLÉTER : prestataire]` |
| Numéros d'urgence | `[À COMPLÉTER]`, administrables, jamais codés en dur |

## 3. Rôles

| Rôle | Peut faire |
|---|---|
| **Patient** | Gérer son traitement, ses mesures, ses commandes, ses rendez-vous et ses proches |
| **Proche (aidant)** | Consulter ce que le patient a autorisé, recevoir des alertes, appeler, payer |
| **Payeur invité** | Payer une commande par lien sécurisé, sans compte |
| **Pharmacien** | Vérifier les ordonnances, établir les devis, préparer les commandes, gérer son stock |
| **Livreur** | Voir uniquement ses livraisons, mettre à jour leur statut, confirmer la remise |
| **Éditeur santé** | Rédiger et valider les conseils |
| **Administrateur** | Valider les pharmacies et livreurs, gérer les paramètres et litiges. Pas d'accès par défaut aux données médicales |

Un même compte peut cumuler patient et proche. Un proche peut suivre plusieurs patients.

## 4. Fonctionnalités

### 4.1 Compte et inscription
- Inscription par numéro de téléphone + code SMS, puis connexion par mot de passe ou code PIN d'au moins 6 chiffres. Un PIN n'est accepté que sur un appareil déjà vérifié par SMS.
- Une seule question par écran, avec une barre de progression.
- **Inscription assistée** : un proche prépare le compte d'un parent âgé ; le patient confirme par le code reçu sur son propre téléphone.
- Recueil explicite et séparé des consentements (données de santé, notifications, partage avec les proches).

### 4.2 Suivi du traitement
- Ajout d'un médicament : nom, forme, dosage, quantité par prise, horaires, consignes (avant, pendant, après le repas), dates de début et de fin, photo de la boîte.
- Fréquences gérées : quotidienne, certains jours, tous les X jours, toutes les X heures, « si besoin ».
- L'écran d'accueil répond à une seule question : **« Que dois-je prendre maintenant ? »** avec un grand bouton « J'ai pris mon médicament ».
- Statuts d'une prise : `PRÉVUE`, `PRISE`, `REPORTÉE`, `SAUTÉE` (motif facultatif), `MANQUÉE`. Annulation possible pendant quelques minutes en cas d'erreur.
- Rappels progressifs, aux délais configurables :
  1. à l'heure prévue : notification ;
  2. +15 min : deuxième notification ;
  3. +30 min : SMS ;
  4. +60 min : prise marquée `MANQUÉE` et proches autorisés prévenus.
- Modifier un traitement ne change jamais l'historique des prises passées.
- Stock restant estimé et alerte de renouvellement 7 jours avant la rupture.
- Calendrier et taux d'observance sur 7, 30 et 90 jours, exprimés de manière encourageante, jamais culpabilisante.

### 4.3 Mesures de santé
- Glycémie (g/L et mg/dL, contexte à jeun ou après repas), tension, poids, pouls, température, symptômes.
- Courbes simples, avec un résumé textuel équivalent.
- Les seuils personnels sont ceux indiqués par le médecin du patient et saisis comme tels. L'application n'en propose et n'en calcule aucun.
- Hors seuil : message neutre validé par un professionnel, contact du médecin ou d'un proche proposé.
- **Rapport PDF** pour le médecin : traitements, observance, mesures, sur la période choisie.

### 4.4 Conseils et bonnes pratiques
- Fiches par maladie : alimentation, activité physique, soins, signes qui doivent alerter. Format court, illustré, avec lecture audio.
- Circuit de publication : `BROUILLON → EN RELECTURE → VALIDÉ → PUBLIÉ → ARCHIVÉ`. Aucune fiche publiée sans validation d'un professionnel identifié, une source et une date de révision.
- Tu peux créer des fiches de démonstration, clairement marquées « contenu d'exemple non validé » et impossibles à publier en production.

### 4.5 Commande de médicaments
- Choix d'une pharmacie partenaire (proximité, horaires, garde), envoi de la photo de l'ordonnance ou renouvellement d'une commande.
- Le pharmacien examine l'ordonnance, puis accepte avec un devis, propose un équivalent ou refuse avec un motif. **Un équivalent exige toujours l'accord du patient.**
- Aucune commande de médicament sur ordonnance ne peut être payée avant la validation du pharmacien.
- Une liste administrable définit les médicaments exclus de la livraison.
- Machine à états stricte, transitions contrôlées côté serveur et historisées :

```
BROUILLON → SOUMISE → EN_VÉRIFICATION → DEVIS_ENVOYÉ → EN_ATTENTE_PAIEMENT
→ PAYÉE → EN_PRÉPARATION → PRÊTE → EN_LIVRAISON → LIVRÉE

Sorties : REFUSÉE, EXPIRÉE, ANNULÉE, LIVRAISON_ÉCHOUÉE, REMBOURSÉE
```

- Retrait en pharmacie possible (`PRÊTE → RETIRÉE`).
- Une livraison échouée peut être replanifiée, ou annulée avec remboursement.

### 4.6 Paiement par le patient ou par un tiers
- Trois possibilités : payer soi-même, demander à un proche, partager un **lien de paiement** (WhatsApp, SMS).
- Le lien de paiement est signé, expirable, révocable et à usage unique. Il montre seulement le prénom du patient, le montant, la pharmacie et un message facultatif. **Il ne révèle ni la maladie, ni les médicaments, ni l'adresse.**
- Le règlement va à la pharmacie via le prestataire, jamais au patient : le donateur sait que l'argent finance bien les médicaments.
- Paiement partagé entre plusieurs personnes : montant restant visible, expiration, remboursement automatique si l'objectif n'est pas atteint.
- Prise en charge récurrente : le proche reçoit une demande à approuver à chaque échéance, avec un plafond. Aucun prélèvement silencieux.
- Reçu pour le payeur, message de remerciement du patient en un geste.
- Règles techniques :
  - montants entiers (`integer`/`bigint`) dans la plus petite unité de la devise, jamais de flottant ;
  - montant toujours calculé côté serveur ;
  - clé d'idempotence sur chaque création de paiement ;
  - webhooks signés, dédupliqués, tolérants au désordre ;
  - le statut vient du prestataire (webhook ou vérification serveur), jamais du navigateur ;
  - tâche de réconciliation pour les paiements bloqués ;
  - aucune donnée de carte ne transite ni n'est stockée chez nous.

### 4.7 Livraison
- Deux modes derrière une même interface `DeliveryProvider` : livreur désigné par la pharmacie ou service tiers.
- Le livreur voit l'adresse, le contact et un numéro de colis, **jamais le contenu ni la maladie**.
- Adresses adaptées au terrain : quartier, point de repère, position GPS facultative, note vocale facultative.
- Remise confirmée par un code à 4 chiffres communiqué au patient, avec tentatives limitées. Procédure de secours tracée si le patient n'a pas son téléphone.
- Suivi par étapes claires (« Votre livreur est en route ») avec bouton d'appel.

### 4.8 Proches et aidants
- Invitation par téléphone ou QR code, acceptée par les deux parties.
- Permissions **séparées, choisies par le patient et révocables immédiatement** : voir les prises, recevoir les alertes, voir les mesures, voir les rendez-vous, gérer les traitements, payer.
- Tableau de bord du proche : « Maman a pris ses médicaments ce matin », avec la prochaine prise et les alertes.
- Boutons **Appeler** (`tel:`) et **Envoyer un rappel**. Possibilité de noter : « Je l'ai eue, elle l'a pris », ce qui enregistre une prise *déclarée par le proche*, distincte de celle du patient.
- Ordre d'escalade : si le proche n° 1 ne réagit pas, prévenir le n° 2.
- Le patient voit qui a consulté ses données.

### 4.9 Rendez-vous
- Consultations, analyses, contrôles : date, lieu, praticien, documents à apporter, questions à poser.
- Rappels à J-7, J-1 et H-2, configurables. Proposition à un proche d'accompagner.
- Vue agenda en liste par défaut, export `.ics`, notes et prochain rendez-vous après la visite.

### 4.10 Demande d'aide
- Bouton **« J'ai besoin d'aide »** visible sur tous les écrans du patient.
- Choix simples en grandes tuiles : « Je ne me sens pas bien », « Je n'ai plus de médicaments », « Je n'arrive pas à utiliser l'application », « Appelez-moi ».
- Notification et SMS aux proches, position partagée seulement si le patient l'accepte.
- Le patient voit qui a reçu et qui a répondu (« Paul a vu votre message, il vous appelle »). Relance puis escalade sans réponse.
- Pour « Je ne me sens pas bien », les numéros d'urgence s'affichent **en premier**, avec appel direct. L'écran précise que Salissa n'est pas un service d'urgence. Si l'envoi échoue ou sans connexion, le dire clairement et proposer l'appel ou le SMS natif.

### 4.11 Autres fonctions utiles
**À inclure dans la première version :**
- Carte d'urgence avec QR code (allergies, traitements, contacts), activable et révocable par le patient.
- Lecture audio des écrans clés et des rappels.
- Mode simplifié : trois actions seulement (mes médicaments, appeler, aide).
- Fonctionnement hors connexion pour les prises du jour.

**À prévoir plus tard, sans les développer maintenant :**
- Messagerie avec la pharmacie, saisie vocale, rappels par appel vocal automatisé, WhatsApp, espace médecin, lecture automatique d'ordonnance avec validation humaine, objets connectés.

## 5. Garde-fous de santé (non négociables)

- Salissa accompagne ; elle ne diagnostique pas, ne prescrit pas et ne modifie jamais une dose.
- Ne génère aucune recommandation de dose, de rattrapage de dose, d'interaction ou de seuil médical. En cas d'oubli, afficher : « Suivez la consigne de votre médecin ou contactez votre pharmacien. »
- Aucun conseil médical n'est généré par IA pour les utilisateurs.
- Une absence de confirmation ne prouve pas que la prise a été oubliée. Écrire « prise non confirmée » aux proches, jamais « n'a pas pris son traitement ».
- Les notifications sur écran verrouillé sont neutres (« C'est l'heure de votre rappel Salissa ») sauf choix contraire du patient. Les SMS restent toujours neutres.

## 6. Architecture

Monolithe modulaire dans un monorepo **pnpm workspaces**. Pas de microservices.

```
salissa/
├── apps/
│   ├── api/                    # NestJS (API REST)
│   │   ├── prisma/             # schéma, migrations, seed
│   │   ├── src/
│   │   │   ├── main.ts         # point d'entrée HTTP
│   │   │   ├── worker.ts       # point d'entrée des tâches de fond
│   │   │   ├── common/         # guards, filtres, intercepteurs, pipes
│   │   │   ├── config/         # configuration typée et validée
│   │   │   ├── infrastructure/ # prisma, redis, stockage, sms, push, paiement
│   │   │   └── modules/        # auth, users, care-circle, treatments, intakes,
│   │   │                       # measurements, advice, pharmacies, prescriptions,
│   │   │                       # orders, payments, deliveries, appointments,
│   │   │                       # help-requests, notifications, audit, admin
│   │   └── test/
│   └── web/                    # Vue 3 (PWA)
│       └── src/
│           ├── app/            # routeur, layouts, plugins
│           ├── features/       # même découpage métier que l'API
│           ├── shared/         # ui, composables, api, utils
│           ├── locales/
│           └── styles/
├── packages/
│   ├── api-client/             # client TypeScript généré depuis OpenAPI
│   └── config/                 # eslint, tsconfig, prettier
├── docker/
├── docs/                       # architecture, ADR, exploitation
├── .github/workflows/
├── compose.yaml
├── compose.prod.yaml
├── AGENTS.md
└── README.md
```

### Backend (NestJS)
- TypeScript `strict`, `any` interdit sauf justification.
- Contrôleurs fins, logique dans les services, accès aux données isolé. Un module n'accède pas directement aux tables d'un autre : il passe par son service ou par un événement.
- **Prisma** pour l'ORM et les migrations ; SQL explicite pour les contraintes que Prisma n'exprime pas.
- DTO validés (`whitelist`, `forbidNonWhitelisted`, `transform`), réponses explicites, jamais d'entité brute renvoyée.
- API versionnée `/api/v1`, documentée avec OpenAPI, erreurs au format `application/problem+json` avec un code stable traduisible.
- **BullMQ + Redis** pour rappels, SMS, escalades, PDF et réconciliation : tâches idempotentes, nouvelles tentatives avec délai exponentiel, suivi des échecs.
- Pattern **outbox** pour les événements critiques (paiement confirmé, demande d'aide, alerte de prise).
- Prestataires externes derrière des interfaces (`PaymentProvider`, `SmsProvider`, `PushProvider`, `StorageProvider`, `DeliveryProvider`), avec une implémentation simulée pour le développement. L'application refuse de démarrer en production avec une implémentation simulée.

### Frontend (Vue.js)
- Vue 3, `<script setup lang="ts">`, Vite, Vue Router, Pinia.
- Pinia pour l'état de l'interface et la session ; TanStack Query pour les données du serveur.
- Formulaires : VeeValidate + Zod. i18n : vue-i18n, aucun texte en dur dans les composants.
- Tailwind CSS avec des design tokens centralisés, composants accessibles basés sur Reka UI.
- Composants courts, logique dans des composables, routes chargées à la demande.
- **PWA** installable : l'écran du jour et les traitements restent lisibles hors connexion. Les prises confirmées hors ligne entrent dans une file locale (IndexedDB) et se synchronisent avec un UUID généré par le client pour éviter les doublons. L'état « enregistré sur ce téléphone, pas encore envoyé » est visible.
- Prévoir les limites des notifications web, notamment sur iPhone où l'installation sur l'écran d'accueil est requise : guide d'installation illustré et SMS de secours.
- Budget sur Android d'entrée de gamme en 3G : JavaScript initial < 200 Ko compressé, LCP < 2,5 s sur l'accueil patient.

## 7. Données

- PostgreSQL, clés UUID, `snake_case` en base, `created_at`/`updated_at` partout.
- Horodatages en `timestamptz` (UTC). Les horaires de prise sont stockés en **heure locale + fuseau du patient**, puis convertis à la génération.
- Prises générées sur une fenêtre glissante de 14 jours, avec contrainte unique `(schedule_id, scheduled_at)` pour empêcher les doublons.
- Contraintes en base et pas seulement dans le code : clés étrangères, `CHECK`, unicité, index sur les requêtes fréquentes.
- Transactions et verrouillage pour stock, paiements et changements de statut.
- Pagination par curseur sur les listes longues.
- Modèle minimal attendu : `users`, `sessions`, `patient_profiles`, `conditions`, `care_relationships`, `care_permissions`, `consents`, `treatments`, `treatment_schedules`, `intakes`, `measurements`, `advice_articles`, `pharmacies`, `pharmacy_staff`, `products`, `pharmacy_stock`, `prescriptions`, `orders`, `order_items`, `order_status_history`, `payment_requests`, `payments`, `refunds`, `deliveries`, `appointments`, `help_requests`, `help_request_recipients`, `notifications`, `audit_logs`, `outbox_events`.
- Fournis un diagramme ER en Mermaid dans `docs/`.

## 8. Sécurité et vie privée

- Argon2id pour les mots de passe et PIN. Jetons d'accès courts, jetons de rafraîchissement rotatifs et révocables, en cookies `HttpOnly`, `Secure`, `SameSite`, avec protection CSRF. Jamais de jeton dans `localStorage`.
- Codes SMS à durée courte, hachés, avec limites par numéro, appareil et IP. Mêmes réponses que le compte existe ou non.
- Double authentification obligatoire pour pharmaciens et administrateurs.
- Autorisation à deux niveaux : rôle **et** droit sur la ressource précise. Chaque endpoint patient vérifie la relation et la permission. Refus par défaut.
- Chiffrement applicatif des champs les plus sensibles, clés hors base et rotation prévue.
- Ordonnances dans un stockage privé compatible S3, URL signées de courte durée, contrôle du type réel et de la taille, métadonnées EXIF supprimées.
- Journal d'audit en ajout seul pour tout accès aux données de santé par un tiers.
- Aucune donnée de santé, aucun numéro complet, code ou jeton dans les logs, URL ou outils de suivi d'erreurs.
- En-têtes de sécurité, CSP stricte, CORS restreint, limitation de débit, analyse des dépendances.
- Export et suppression du compte par l'utilisateur, durées de conservation configurables.
- Hors connexion : stocker le strict minimum et l'effacer à la déconnexion.
- Crée `docs/conformite.md` : points à faire valider par un juriste (protection des données de santé, vente et livraison de médicaments, hébergement) pour le pays de lancement. **N'affirme pas que l'application est conforme.**

## 9. Accessibilité et design

Objectif : **WCAG 2.2 niveau AA**, avec des exigences renforcées pour les personnes âgées.

- Texte courant de 18 px minimum, réglage de taille intégré, mise en page intacte à 200 % de zoom.
- Contraste ≥ 7:1 pour le texte principal, ≥ 4,5:1 pour le reste.
- Zones tactiles ≥ 48 × 48 px ; ≥ 64 px de haut pour les actions principales du patient.
- Une action principale par écran. Icône **toujours** accompagnée d'un texte. Jamais d'information transmise par la couleur seule.
- Phrases courtes, mots du quotidien : « Mes médicaments » et non « Observance thérapeutique ».
- Aucun geste complexe indispensable, aucun message important qui disparaît seul, aucun délai court imposé.
- Navigation clavier complète, focus visible, HTML sémantique, `prefers-reduced-motion` respecté, compatibilité TalkBack et VoiceOver.
- Erreurs : dire ce qui s'est passé et quoi faire, sans jargon. Conserver la saisie.
- Confirmation explicite ou annulation pour toute action importante.

**Responsive, mobile d'abord**, de 320 px aux grands écrans :
- mobile : barre du bas avec 4 entrées maximum, libellés visibles ;
- tablette : deux colonnes quand c'est utile ;
- ordinateur : navigation latérale, tableaux denses pour pharmacie et administration.

**Direction visuelle :** chaleureuse, calme et digne, sans infantiliser. Évite l'esthétique hospitalière froide et les gabarits génériques (dégradés violets, cartes identiques partout). Propose une palette avec les contrastes mesurés, une typographie très lisible hébergée localement, et un thème sombre. Réserve le rouge aux urgences et aux erreurs.

Chaque écran gère ses états : chargement, vide, erreur, hors connexion, succès.

Avant de coder les écrans, crée une page interne `/design-system` avec tous les composants et leurs états, et fais-la-moi valider.

## 10. Qualité

- Unitaires (Vitest ou Jest) : calcul des horaires, observance, permissions, machine à états, montants.
- Intégration de l'API avec une vraie base PostgreSQL (Testcontainers).
- Bout en bout (Playwright) sur mobile et ordinateur, avec contrôles axe-core automatiques.
- Couverture ≥ 80 % sur la logique métier critique, sans tests artificiels.

**Scénarios obligatoires :**
1. Un patient confirme une prise hors connexion ; elle se synchronise une seule fois.
2. Une prise non confirmée déclenche les rappels puis l'alerte au proche.
3. Un proche dont l'accès est révoqué perd immédiatement l'accès et les alertes.
4. Un utilisateur ne peut pas lire les données d'un autre patient en changeant un identifiant.
5. Un webhook de paiement reçu deux fois ne crédite la commande qu'une fois.
6. Un lien de paiement expiré ou déjà utilisé est refusé et ne révèle aucune donnée médicale.
7. Une commande suit tout le parcours, de l'ordonnance à la remise avec code.
8. Une demande d'aide sans réponse est transmise au proche suivant.

ESLint, Prettier, hooks de pre-commit, Conventional Commits. CI GitHub Actions : lint → types → tests → build → analyse de sécurité → images Docker.

## 11. Docker et déploiement

- `Dockerfile` multi-étapes pour `api` et `web` : images légères, utilisateur non root, versions figées, `.dockerignore`, healthcheck.
- `compose.yaml` (développement) : `api`, `worker`, `web`, `postgres`, `redis`, stockage compatible S3 activement maintenu, capture d'e-mails ; rechargement à chaud. **Un seul `docker compose up` doit suffire.**
- `compose.prod.yaml` : reverse proxy avec HTTPS automatique (Caddy), réseau interne, seuls les ports 80/443 exposés, limites de ressources, redémarrage automatique, volumes persistants.
- Migrations exécutées par une tâche dédiée avant le démarrage de l'API, jamais par chaque réplique.
- `.env.example` documenté, configuration validée au démarrage, secrets hors du dépôt et des images.
- `/health/live` et `/health/ready`, logs JSON avec identifiant de requête, arrêt propre.
- Script de sauvegarde PostgreSQL chiffrée **et** procédure de restauration testée, dans `docs/exploitation.md`.

## 12. Phases

| Phase | Contenu | Terminée quand |
|---|---|---|
| **0. Socle** | Monorepo, Docker, CI, configuration, santé, `AGENTS.md` résumant les règles de ce prompt, ADR | `docker compose up` lance tout, la CI passe |
| **1. Design system et comptes** | Tokens, composants, `/design-system`, authentification, rôles, consentements | Inscription complète sur mobile, axe sans violation sérieuse |
| **2. Traitements** | Médicaments, horaires, prises, rappels, hors connexion | Scénario 1 validé |
| **3. Proches et aide** | Invitations, permissions, alertes, demande d'aide | Scénarios 2, 3, 4 et 8 validés |
| **4. Suivi** | Mesures, rendez-vous, conseils, PDF, carte d'urgence | Parcours patient complet |
| **5. Pharmacie** | Espace pharmacien, ordonnances, devis, stock, commandes | Commande validée jusqu'au devis |
| **6. Paiement et livraison** | Paiement par soi, proche ou lien, remboursements, livraison | Scénarios 5, 6 et 7 validés |
| **7. Administration et production** | Back-office, audit, sécurité, performance, sauvegardes, documentation | Déploiement de production répété avec succès |

À la fin de chaque phase, donne-moi :
1. ce qui a été fait et comment le tester à la main ;
2. le résultat des tests ;
3. les décisions prises et les limites connues ;
4. un message de commit proposé.

Fournis un jeu de données fictif : un patient, deux proches, une pharmacie, un livreur, un administrateur. Aucune donnée réelle.

## 13. Pour commencer

Lis tout ce document, puis réponds avec :
1. ta compréhension du projet en 5 lignes maximum ;
2. les contradictions ou risques que tu vois ;
3. tes questions bloquantes, 5 au maximum, avec une réponse par défaut pour chacune ;
4. le plan de la phase 0.

**N'écris aucun code avant ma validation de ce plan.**

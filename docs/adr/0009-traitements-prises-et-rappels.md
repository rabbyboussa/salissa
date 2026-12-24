# ADR 0009 : traitements, prises et rappels (phase 2)

- **Statut** : accepté
- **Contexte** : le patient doit savoir quoi prendre et quand, confirmer une prise même sans réseau, et être rappelé sans que Salissa ne donne jamais un avis médical.

## Décisions

1. **Salissa recopie, ne calcule pas.** Nom, forme, dosage (texte libre « tel qu'écrit sur la boîte »), quantité par prise et consigne du médecin sont saisis par la personne et affichés tels quels. Aucun plafond, rattrapage ou interaction n'est calculé. « Si besoin » = aucune prise programmée, un bouton « J'en ai pris » qui note l'heure.
2. **Horaires versionnés.** `treatment_schedules` porte `valid_from`/`valid_to` : modifier un horaire ferme l'ancienne version et en crée une nouvelle (index unique « un horaire courant par traitement »). L'historique des prises ne change jamais. Chaque prise garde une **copie** du nom, du dosage et de la quantité au moment de sa création.
3. **Heure locale + fuseau.** Les prises sont générées sur 14 jours glissants à partir de l'heure locale du patient, puis stockées en `timestamptz` UTC. Heure inexistante (passage à l'heure d'été) : l'instant juste après le saut ; heure répétée : la première occurrence. Aucune prise passée n'est inventée à la création d'un traitement.
4. **Journal des événements en ajout seul** (`intake_events`, trigger qui interdit UPDATE/DELETE) : prise, saut, report, annulation, « non confirmée ». L'état d'une prise est la conséquence de ces événements, calculée par une fonction pure (`intake-state`), testée sans base.
5. **Synchronisation idempotente.** Chaque action porte un `client_event_id` (UUID créé sur l'appareil). Le serveur l'applique au plus une fois (contrainte d'unicité + verrou de ligne `FOR UPDATE`) ; un renvoi, même en parallèle, répond « doublon ». Le serveur garde l'heure **déclarée** par l'appareil et l'heure **reçue** ; une heure déclarée dans le futur est ramenée à l'heure de réception (+5 min de tolérance). Annulation : 10 minutes. Confirmation tardive : jusqu'à 24 h après une prise « non confirmée », marquée « en retard ».
6. **Rappels à l'étape.** Une tâche BullMQ toutes les 60 s lit les prises dues (`FOR UPDATE SKIP LOCKED`) et fait avancer un `reminder_stage` **avant** d'envoyer : au pire un rappel est perdu, jamais envoyé deux fois (au plus une fois). Étapes par défaut : rappel à l'heure (push), second rappel à +15 min, SMS neutre à +30 min, « prise non confirmée » à +60 min. Les délais se règlent (cohérence imposée : second rappel < SMS < non confirmée).
7. **Textes neutres.** Notification écran verrouillé et SMS : « C'est l'heure de votre rappel Salissa. » Le service worker affiche ce texte quoi que le serveur envoie. Un oubli n'est jamais affirmé : « prise non confirmée », et l'écran renvoie à « Suivez la consigne de votre médecin ou contactez votre pharmacien. »
8. **Sans consentement aux notifications, aucun rappel** : la trace de notification est marquée « ignorée » et la prise passe à « non confirmée » au délai prévu.
9. **Événement `intake.missed` par outbox** (identifiants seulement, aucune donnée de santé) : la phase 3 s'y abonnera pour prévenir les proches. Entre modules, un bus interne (`treatment.changed`) évite qu'un module lise les tables d'un autre.
10. **Stock déclaré.** Décrémenté / rétabli par une requête SQL atomique (`GREATEST(…, 0)`, jamais négatif). Estimation « il reste environ N jours » et alerte de renouvellement (≤ 7 jours, une seule fois par seuil). C'est une aide à l'organisation, pas un avis.
11. **Photo de boîte** : le type est lu dans les octets (JPEG, PNG, WebP), pas dans l'extension ; l'image est réencodée en WebP (≤ 1280 px), ce qui supprime EXIF et GPS ; stockage S3 privé, accès par URL signée de courte durée (`GET /treatments/:id/photo`).
12. **Hors connexion (PWA).** IndexedDB ne contient que : prénom et rôles de la dernière session, l'écran « aujourd'hui + demain » et la file des actions non envoyées. Tout est effacé à la déconnexion (et au changement de compte). La file s'envoie au retour du réseau, à l'ouverture et toutes les 5 s tant qu'elle n'est pas vide ; un lot refusé définitivement (4xx) est écarté et signalé pour ne pas bloquer le reste.
13. **Web Push standard (VAPID)** derrière `PushProvider` (implémentations `webpush` et simulée). Clés dans l'environnement ; l'API refuse de démarrer si `PUSH_PROVIDER=webpush` sans clés. Un abonnement expiré (404/410) est supprimé.

## Conséquences et limites

- **Aucun rappel hors connexion** : une PWA ne peut pas programmer de rappel local fiable ; les rappels viennent du serveur. L'écran le dit.
- **L'horloge de l'appareil peut être fausse** : le serveur garde les deux heures, mais l'heure déclarée sert à l'affichage et à l'historique.
- **IndexedDB n'est pas chiffrée** : quiconque a accès au téléphone déverrouillé peut lire les prises du jour. Voir `docs/conformite.md`.
- Le SMS est simulé ; le Web Push n'est testé que contre l'implémentation simulée (aucun navigateur réel n'a reçu de push dans les tests automatiques).
- Seul le patient crée et modifie ses traitements ; les droits des proches arrivent en phase 3.

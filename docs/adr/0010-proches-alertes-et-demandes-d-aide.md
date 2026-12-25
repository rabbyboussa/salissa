# ADR 0010 : proches, alertes et demandes d'aide (phase 3)

- **Statut** : accepté
- **Contexte** : le patient doit pouvoir être entouré sans perdre le contrôle de ses données de santé, et obtenir de l'aide même quand il ne sait pas comment s'y prendre.

## Décisions

1. **Droits séparés, relus à chaque requête.** `care_relationships` (lien) + `care_permission_grants` (un droit par ligne). Aucun cache ni jeton ne porte un droit : chaque appel d'un proche relit le lien actif et le droit précis. **Une révocation vaut donc immédiatement**, y compris pour une session déjà ouverte (scénario 3). Sans lien actif la réponse est « introuvable » (404, identique pour un identifiant inexistant) ; avec un lien mais sans le droit, « droit refusé » (403).
2. **Six droits prévus, deux utilisés.** `VIEW_INTAKES` et `RECEIVE_ALERTS` servent dès maintenant ; mesures, rendez-vous, gestion des traitements et paiement sont dans le modèle mais sans écran (ils arrivent avec leurs fonctions). L'interface ne propose que les deux premiers.
3. **Invitations acceptées par les deux parties.** Le patient invite par numéro (le proche accepte), ou le proche demande (le patient accepte et **choisit les droits**, même une liste vide), ou QR code : jeton aléatoire à usage unique, valable 24 h, **stocké haché**, présenté dans le fragment `#` de l'adresse (jamais envoyé au serveur, effacé de la barre d'adresse). Le proche doit déjà avoir un compte « proche » : la réponse à une invitation par numéro est la même que le numéro ait un compte ou non (on ne révèle pas qui est inscrit). 20 invitations par jour au plus.
4. **Écrire ≠ lire.** « Je l'ai vue la prendre » exige `VIEW_INTAKES` (choix par défaut, voir limites) et crée une prise **déclarée par le proche** (`actor = CAREGIVER`, auteur dans le journal), distincte de la confirmation du patient et affichée comme telle aux deux.
5. **Alertes à escalade** (`care_alerts` + `care_alert_deliveries`). Deux types : prise non confirmée (événement outbox `intake.missed`) et demande d'aide. Le proche n° 1 est prévenu, puis le suivant si personne ne répond « je m'en occupe » dans le délai (10 min pour l'aide, 20 min pour une prise non confirmée, réglables par le patient). « J'ai vu » n'arrête pas l'escalade ; « je m'en occupe » oui. Seuls les proches **éligibles à l'instant de l'envoi** (lien actif + droit) sont prévenus. Ordre choisi par le patient.
6. **Au plus une fois, idempotent.** La ligne d'envoi est écrite avant l'envoi (sous verrou) ; une alerte par prise (index unique) ; une demande d'aide par `requestId` créé sur l'appareil. L'outbox est livrée « au moins une fois » par un relais (`SKIP LOCKED`) et les gestionnaires sont idempotents. L'alerte se referme d'elle-même si la prise est confirmée entre-temps.
7. **Textes neutres.** Push et SMS au proche : « Vous avez une alerte Salissa. Ouvrez l'application. » ; pour une demande d'aide : « {Prénom} a demandé de l'aide sur Salissa. Ouvrez l'application. » Ni maladie, ni type de besoin, ni nom de médicament. Dans l'application, on écrit « prise non confirmée », jamais « oubli », et on rappelle que cela ne prouve pas que la prise n'a pas eu lieu.
8. **Demande d'aide.** Quatre choix en grandes tuiles. Pour « Je ne me sens pas bien », les numéros d'urgence s'affichent **avant** le bouton qui prévient les proches, avec la mention que Salissa n'est pas un service d'urgence. Les numéros viennent de `EMERGENCY_NUMBERS` : **aucun par défaut, aucun inventé**. Hors connexion ou en cas d'échec : message clair, bouton « Réessayer » (même `requestId`, donc sans doublon) et appels directs. 5 demandes par heure au plus.
9. **Position facultative.** Demandée à chaque fois par une case à cocher, jamais mémorisée ; chiffrée (AES-GCM) ; visible des seuls proches prévenus ; **effacée au bout de 24 h** par une tâche horaire. Lien `geo:` natif, aucun service de cartes tiers.
10. **Journal des consultations** (`data_access_log`, ajout seul, trigger anti-modification) : tableau de bord consulté, alerte lue, prise déclarée, rappel envoyé. Le patient le voit.
11. **« Envoyer un rappel »** : notification neutre au patient, pas plus d'une toutes les 10 minutes par proche.

## Conséquences et limites

- Le proche voit le **numéro du patient** (bouton « Appeler », lien `tel:`) s'il a `VIEW_INTAKES`. À valider (voir `docs/conformite.md`).
- Déclarer une prise exige seulement `VIEW_INTAKES` : un droit d'écriture distinct est peut-être préférable ; à décider.
- Un proche sans compte « proche » ne peut pas être invité par numéro (pas de SMS vers un numéro inconnu : risque d'abus). Il doit s'inscrire d'abord, ou utiliser le QR code.
- Les alertes dépendent des tâches de fond (worker) : sans lui, ni rappels ni escalade. Les envois SMS sont simulés ; le push n'est testé que contre l'implémentation simulée.
- Un événement outbox dont le traitement échoue en boucle n'a pas encore de plafond d'essais ni de file d'échecs.

# ADR 0011 : suivi (phase 4)

- **Statut** : accepté
- **Contexte** : le patient doit noter ses mesures et ses rendez-vous, lire des conseils fiables, préparer une consultation et avoir une information utile en cas d'urgence, sans que Salissa ne s'érige en avis médical.

## Décisions

1. **Mesures en entiers.** Glycémie en mg/dL (1 g/L = 100 mg/dL, exact), tension en mmHg (`value1` haute, `value2` basse), poids en unités de 100 g, pouls en battements/min, température en dixièmes de °C. Aucun flottant. Les `CHECK` en base sont des garde-fous de saisie (virgule oubliée), **jamais des seuils médicaux**. `client_event_id` rend l'envoi idempotent.
2. **Seuils saisis, jamais proposés.** Une valeur « hors seuil » (bas/haut) n'est calculée que contre les valeurs que le patient a recopiées de son médecin, par type (et à jeun / après repas pour la glycémie). Sans seuil saisi, aucun message. Le texte affiché est neutre : « Cette mesure sort des valeurs données par votre médecin. Contactez-le, ou appelez un proche. » (**à faire valider par un professionnel**).
3. **Proches.** `VIEW_MEASURES` donne les mesures **et les symptômes** ; `VIEW_APPOINTMENTS` donne les rendez-vous (sans notes ni questions). Les droits sont relus à chaque requête, chaque lecture est inscrite au journal. Un proche peut être proposé comme accompagnant d'un rendez-vous (il doit avoir `VIEW_APPOINTMENTS`) et accepte ou décline.
4. **Rappels de rendez-vous** J-7, J-1 et H-2 (décalages réglables, 3 au plus). Chaque rappel part au plus une fois (ligne unique écrite avant l'envoi), dans une tolérance de 30 minutes : un rappel manqué est abandonné plutôt qu'envoyé en retard. Notification **neutre** écran verrouillé ; le fichier `.ics` s'intitule « Rendez-vous Salissa », le praticien et le lieu étant dans LOCATION/DESCRIPTION.
5. **Conseils.** Flux `DRAFT → IN_REVIEW → VALIDATED → PUBLISHED → ARCHIVED`. Une contrainte en base exige, pour valider ou publier, un relecteur identifié (nom, titre), une source et une date de révision. Le contenu n'est modifiable qu'en brouillon ; texte brut uniquement. Les fiches d'exemple (`is_sample`, « contenu d'exemple non validé ») ne sont **ni publiables ni servies en production**. Rôle `HEALTH_EDITOR` (sans double authentification, il ne voit aucune donnée de patient).
6. **Rapport PDF** (pdfkit, MIT) généré par une tâche de fond (nouvelles tentatives à délai exponentiel), stocké en privé, URL signée de 60 s, conservé 7 jours puis purgé, 5 demandes par heure, période de 366 jours au plus. Il reprend des faits (traitements, prises « non confirmées », mesures, valeurs données par le médecin) et un avertissement : aucune interprétation.
7. **Carte d'urgence.** Jeton aléatoire stocké haché (SHA-256), durée choisie par le patient, révocable, régénérable (l'ancien QR cesse de marcher). La page publique n'affiche que ce que le patient a coché (prénom seul), en lecture seule, sans compte. `POST /emergency/card/lookup` : limite par IP (20/min, 30 échecs/heure), `Cache-Control: no-store`, **même 404** pour jeton inconnu, révoqué ou expiré. Le jeton voyage dans le fragment `#` de l'adresse, effacé de la barre d'adresse à l'ouverture. Chaque lecture est journalisée (ajout seul, sans adresse IP).
8. **Mode simplifié.** Réglage serveur (`simple_mode`) : trois actions (mes médicaments, appeler, aide). « Appeler » compose le premier contact d'urgence (`tel:`). Lecture à voix haute par l'API Web Speech du navigateur ; la qualité de la voix dépend de l'appareil.

## Conséquences et limites

- Pas d'antidatage des mesures (l'heure est celle de l'envoi) ni de file hors connexion : seulement des nouvelles tentatives idempotentes.
- Toute personne qui possède le lien de la carte d'urgence la lit jusqu'à sa révocation ou son expiration.
- Les fiches d'exemple n'existent qu'en développement ; aucun contenu médical réel n'est fourni.
- Les notifications push et SMS restent simulés hors production.

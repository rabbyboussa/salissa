# ADR 0007 : prestataires simulés et refus de démarrer en production

- **Statut** : accepté
- **Décision** : chaque prestataire (SMS, push, paiement, stockage, livraison) est une interface avec une implémentation `mock`. La configuration (`apps/api/src/config/env.ts`) refuse de démarrer en production si l'une d'elles est `mock`, ou si `CORS_ORIGINS` est vide.
- **Conséquence assumée** : tant qu'aucun vrai prestataire n'est branché, `compose.prod.yaml` démarre mais l'API s'arrête avec un message explicite. C'est voulu : il n'est pas possible de mettre en production avec des paiements ou SMS fictifs par erreur.
- **Les implémentations simulées** ne journalisent ni numéro, ni texte de message, ni donnée de santé.
- **Choix des prestataires** (MTN MoMo, Airtel Money, SMS, livraison) : non faits. À renseigner avant la phase 6 ; les API réelles seront lues dans leur documentation officielle, jamais écrites de mémoire.

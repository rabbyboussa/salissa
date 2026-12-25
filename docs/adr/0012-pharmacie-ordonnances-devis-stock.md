# ADR 0012 : pharmacie, ordonnances, devis et stock (phase 5)

- **Statut** : accepté
- **Contexte** : le patient envoie une ordonnance à une pharmacie, qui la vérifie et propose un devis. Les paiements et la livraison arrivent en phase 6 : celle-ci s'arrête à `EN_ATTENTE_PAIEMENT`.

## Décisions

1. **Machine à états côté serveur.** `domain/order-state.ts` est l'unique table des transitions autorisées (état de départ, état d'arrivée, acteur). `OrderFlow` est le seul code qui change un statut : verrou de la ligne (`SELECT … FOR UPDATE`), contrôle, mise à jour et écriture dans `order_events` dans la même transaction. L'historique est **en ajout seul** (trigger). Les états après le paiement sont déclarés mais n'ont pas encore d'entrée dans l'API.
2. **Aucun paiement sans validation du pharmacien.** `prescription_validated_at` est posé à l'envoi du devis ; une contrainte `CHECK` interdit tout statut payable (`AWAITING_PAYMENT` et suivants) sans cette date. `isPayable()` servira de garde à la phase 6.
3. **Pharmacies.** Créées par l'administrateur (statut `PENDING`), rattachées à un pharmacien par son numéro, puis validées. Une pharmacie non validée ne figure pas dans l'annuaire et ne traite aucune commande ; son pharmacien peut préparer stock et horaires. Un pharmacien appartient à une seule pharmacie. Horaires : un créneau par jour, heure locale de la pharmacie ; « ouverte » et « de garde » sont calculés par le serveur.
4. **Ordonnance.** 1 à 4 photos, contrôle du type réel, réencodage WebP (EXIF supprimé), stockage privé, URL signée de 60 s. Le pharmacien ne voit que le **prénom** tant qu'il n'a pas pris la commande en charge ; nom, message et photos ne s'ouvrent qu'après « Commencer l'examen ». Chaque ouverture d'une photo (`PRESCRIPTION_VIEWED`) et chaque consultation d'une commande examinée (`ORDER_VIEWED`) sont inscrites au journal d'accès, que le patient lit. L'administrateur n'a aucun accès aux ordonnances. Les photos sont effacées 90 jours après la fin de la commande, immédiatement pour un brouillon annulé ; un brouillon laissé 30 jours est annulé. Pas de lecture automatique (OCR).
5. **Devis.** Lignes choisies dans le **stock** de la pharmacie : le prix vient du stock, le total est calculé par le serveur, en entiers (FCFA). Une ligne peut être un **équivalent** : texte libre « à la place de … », et **le patient doit cocher son accord** (sinon `equivalent_consent_required`). Salissa ne vérifie pas l'équivalence médicale. Validité : 48 h par défaut, réglable par pharmacie (1 à 168 h). Le patient accepte (avec le mode : retrait ou livraison) ou refuse ; un refus ramène la commande à l'examen et le pharmacien peut envoyer un nouveau devis (version 2…). Un seul devis « vivant » par commande (index unique partiel).
6. **Stock sous verrou.** Envoyer un devis **met de côté** les quantités (`reserved`) : lignes verrouillées dans l'ordre des identifiants (pas d'interblocage), échec si une seule manque (`stock_insufficient`). La réservation est libérée au refus, à l'annulation et à l'expiration. Le pharmacien ne peut pas descendre le stock sous ce qui est promis. Mouvements historisés.
7. **Médicaments non livrables.** Liste tenue par l'administrateur ; un nom de médicament du devis qui contient un nom exclu (mots entiers, sans accents ni casse) rend `deliveryAllowed = false` : seul le retrait est acceptable (`delivery_not_allowed`).
8. **Expiration.** Une tâche de fond (chaque minute) fait expirer les devis périmés (envoyés ou acceptés), libère le stock et prévient le patient. Idempotente. Une seconde tâche, horaire, efface les ordonnances.
9. **Notifications neutres.** « Votre commande Salissa a une mise à jour. Ouvrez l'application. » et « Une commande Salissa est à examiner. » : jamais de médicament, de montant ni de maladie.
10. **Renouvellement.** Crée un brouillon chez la même pharmacie ; l'ordonnance doit être jointe de nouveau (une ordonnance se périme, et le stockage n'est pas partagé entre commandes).

## Conséquences et limites

- Un devis ne peut porter que sur des médicaments du stock de la pharmacie ; pas de ligne libre.
- Les médicaments sans ordonnance ne sont pas encore proposés : toute commande part d'une ordonnance.
- Le délai de paiement après acceptation est la validité du devis (à revoir en phase 6).
- Pas de messagerie avec la pharmacie ; le patient peut l'appeler.
- Le choix de la pharmacie se fait par liste (nom, ville, quartier), sans carte ni géolocalisation.
- L'ordonnance est lue par n'importe quel pharmacien de la pharmacie choisie ; pas encore d'attribution à un seul.

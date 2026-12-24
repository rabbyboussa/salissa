# ADR 0003 : BullMQ et pattern outbox

- **Statut** : accepté (mise en œuvre à partir de la phase 2)
- **Décision** : les tâches de fond passent par BullMQ + Redis (rappels, SMS, escalades, PDF, réconciliation de paiements), idempotentes, avec nouvelles tentatives à délai exponentiel. Les événements critiques (paiement confirmé, demande d'aide, alerte de prise) sont écrits dans la table `outbox_events` dans la même transaction que le changement d'état, puis publiés par le worker.
- **Pourquoi** : éviter de perdre un événement si Redis est indisponible au moment du commit, et d'en émettre un pour une transaction annulée.
- **Phase 0** : seule la connexion BullMQ et une tâche technique `heartbeat` existent.

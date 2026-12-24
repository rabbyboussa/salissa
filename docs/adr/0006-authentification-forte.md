# ADR 0006 : double authentification des pharmaciens et administrateurs

- **Statut** : proposé (implémentation en phases 1 et 5)
- **Décision proposée** : TOTP (application d'authentification) obligatoire, avec codes de secours à usage unique. Le SMS ne sert de repli que sur validation explicite d'un administrateur, car il est plus vulnérable (échange de SIM, interception).
- **Pourquoi** : le prompt impose une double authentification sans préciser le second facteur ; le SMS est déjà le seul canal prévu pour les patients, mais ces deux rôles accèdent à des données bien plus sensibles.
- **Point ouvert** : à confirmer avec le responsable du projet avant la phase 1.

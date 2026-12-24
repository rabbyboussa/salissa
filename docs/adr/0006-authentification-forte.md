# ADR 0006 : double authentification des pharmaciens et administrateurs

- **Statut** : accepté (défauts validés en phase 1 ; TOTP livré en phase 1, écrans pharmacien et administrateur en phase 5)
- **Décision proposée** : TOTP (application d'authentification) obligatoire, avec codes de secours à usage unique. Le SMS ne sert de repli que sur validation explicite d'un administrateur, car il est plus vulnérable (échange de SIM, interception).
- **Pourquoi** : le prompt impose une double authentification sans préciser le second facteur ; le SMS est déjà le seul canal prévu pour les patients, mais ces deux rôles accèdent à des données bien plus sensibles.
- **Point restant** : le repli par SMS validé par un administrateur n'est pas encore implémenté (il dépend de l'écran d'administration, phase 5).

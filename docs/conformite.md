# Points à faire valider par un juriste

> **Ce document n'affirme pas que Salissa est conforme.** Il liste les sujets qu'un juriste local
> doit examiner avant toute mise en service. Pays de lancement par défaut : République du Congo
> (à confirmer). Rien ici n'est un avis juridique.

## 1. Données de santé et vie privée

- Cadre légal applicable aux données de santé et aux données personnelles au Congo (autorité de protection, déclaration ou autorisation préalable, rôle du responsable de traitement et des sous-traitants).
- Base légale et formulation du recueil de consentement : l'application recueille déjà de façon séparée les consentements prévus (données de santé, notifications, partage avec les proches) ; les textes exacts sont à valider.
- Partage avec les proches : valeur juridique du consentement donné par le patient, y compris pour l'**inscription assistée** par un proche.
- Personnes sous tutelle, mineurs, personnes ne pouvant pas consentir : règles applicables.
- Droit d'accès, d'export et de suppression : l'application les prévoit ; les délais et exceptions sont à confirmer.
- **Durées de conservation** (configurables) : à fixer avec le juriste (dossier de santé, factures, journaux d'audit).
- Transferts de données hors du pays (hébergeur, SMS, notifications push, paiement).

## 2. Hébergement

- Où héberger les données de santé (pays, exigences de localisation, certifications éventuelles de l'hébergeur).
- Chiffrement, sauvegardes hors site et leur localisation.
- Contrat de sous-traitance avec l'hébergeur et les prestataires (SMS, paiement, livraison).

## 3. Vente et livraison de médicaments

- Cadre légal de la vente à distance de médicaments et de la livraison (qui peut vendre, qui peut livrer, conditions de transport).
- Statut de la pharmacie partenaire : vérification des agréments et licences (processus de validation des pharmacies et livreurs).
- Ordonnance : conservation de la copie, validité, délivrance de médicaments soumis à prescription ; **liste des médicaments exclus de la livraison** (stupéfiants, produits réglementés) à fournir par un professionnel.
- Équivalents (génériques) : conditions de substitution, accord du patient.
- Responsabilité en cas d'erreur de délivrance, de livraison échouée ou de rupture de la chaîne du froid.

## 4. Paiement

- Statut de l'activité vis-à-vis de la réglementation des services de paiement et de Mobile Money : l'application ne détient pas les fonds, ils vont à la pharmacie via le prestataire ; à faire confirmer.
- Remboursements, litiges, conservation des preuves de paiement, fiscalité (devise XAF).
- Paiement par un tiers : informations affichées au payeur (limitées au strict nécessaire).

## 5. Dispositif médical et responsabilité

- Qualification de l'application (aide au suivi, pas de diagnostic ni de prescription) : à faire confirmer pour qu'elle ne relève pas de la réglementation des dispositifs médicaux.
- Mentions légales et messages d'avertissement (« Salissa n'est pas un service d'urgence »), conditions d'utilisation, responsabilité de l'éditeur.
- Contenus de santé : responsabilité éditoriale, identité et qualification des professionnels relecteurs.

## 6. Communications

- SMS et notifications : consentement, contenu neutre, heures d'envoi.
- Numéros d'urgence affichés : à renseigner et vérifier (ils sont administrables, jamais codés en dur).

## 7. Accessibilité

- Existence d'exigences légales locales d'accessibilité numérique (l'objectif technique est WCAG 2.2 AA).

## 8. Comptes et consentements (phase 1)

À faire valider par un juriste ; rien ici ne vaut conformité.

- **Texte des consentements** (`CONSENT_TEXT_VERSION` dans `apps/api/src/modules/consents/consents.service.ts`) : les trois libellés affichés à l'inscription (données de santé, rappels, partage avec les proches) sont des **propositions de rédaction**, non validées. Chaque consentement enregistre la version du texte affichée.
- **Base légale et consentement explicite** au traitement de données de santé : forme exigée, âge minimal, représentation d'un mineur ou d'un majeur protégé.
- **Inscription assistée** : un aidant déclenche l'envoi d'un SMS au numéro d'un proche avant que ce dernier ait consenti. Vérifier que cet envoi, limité au prénom et au numéro saisis par l'aidant, est acceptable ; le compte reste inactif tant que le proche n'a pas lui-même validé le code et donné son accord.
- **Numéro de téléphone** : stocké chiffré et indexé par empreinte ; localisation des données, durée de conservation, droit d'accès, de rectification et de suppression (la suppression du compte retire le consentement aux données de santé : procédure à définir).
- **Format du numéro congolais** (+242, 9 chiffres) : à confirmer avec l'opérateur ou le prestataire SMS.
- **Journaux de sécurité** (échecs de connexion, limites) : durée de conservation et information des utilisateurs.
- **Sessions et appareils** : cookie d'appareil de confiance (30 jours) ; information et recueil éventuel du consentement pour ce traceur strictement nécessaire.

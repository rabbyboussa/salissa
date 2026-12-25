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

## 9. Traitements, rappels et hors connexion (phase 2)

À faire valider par un juriste et, pour la qualification, par un professionnel du dispositif médical :

- **Données de santé sur l'appareil.** L'écran « aujourd'hui et demain » (nom de médicament, dosage, heure) et la file d'actions sont gardés dans IndexedDB, **non chiffrée**, pour fonctionner hors connexion. Effacement à la déconnexion et au changement de compte ; reste lisible par quiconque utilise le téléphone déverrouillé. Faut-il un chiffrement local ou un code d'ouverture de l'application ?
- **Notifications.** Le texte écran verrouillé et SMS est neutre. Les abonnements Web Push (adresse du service du navigateur et clés) sont des données personnelles : durée de conservation et information à prévoir.
- **Photos de boîtes.** Données de santé : stockage privé, URL signées courtes, EXIF supprimé. Durée de conservation et suppression à la fermeture du compte à définir.
- **Rôle de l'application.** Salissa enregistre ce que la personne déclare et rappelle des horaires qu'elle a elle-même saisis. Elle ne conseille ni dose, ni rattrapage, ni interaction. L'estimation « il reste environ N jours » et le pourcentage de prises confirmées sont des chiffres d'information : leur qualification éventuelle comme fonction médicale est à confirmer.
- **Vocabulaire.** « Prise non confirmée » plutôt que « oubli » ; le message renvoie au médecin ou au pharmacien.
- **Limites techniques à communiquer** : pas de rappel hors connexion, horloge de l'appareil non fiable, rappels non garantis (fournisseur de push, économie d'énergie du téléphone).

## 10. Proches, alertes et demandes d'aide (phase 3)

À faire valider par un juriste (et, pour l'urgence, par un professionnel de santé) :

- **Partage avec des tiers.** Un proche accède à des données de santé (prises, alertes) sur décision du patient, droit par droit, révocable immédiatement. Le consentement « partage avec les proches » (phase 1) suffit-il, ou faut-il un accord par proche ? Le journal des consultations est visible du patient ; durée de conservation à fixer.
- **Numéro de téléphone du patient** montré au proche qui peut voir ses prises (bouton « Appeler ») : à confirmer.
- **Alertes.** Les SMS et notifications aux proches sont neutres. Le prénom du patient figure dans l'alerte d'une demande d'aide. Une absence de confirmation est toujours « prise non confirmée ».
- **Demande d'aide et urgence.** Salissa n'est pas un service d'urgence ; l'écran le dit. Les numéros d'urgence sont saisis par l'exploitant (`EMERGENCY_NUMBERS`), jamais devinés : **à renseigner et vérifier avant toute mise en service**. Aucune garantie de délai ni de réception (réseau, téléphone éteint, proche indisponible) : à formuler dans les conditions d'utilisation. Responsabilité en cas d'alerte non reçue : à examiner.
- **Position.** Partagée par choix, chiffrée, effacée après 24 h. Base légale et information à prévoir.
- **Invitations.** Anti-énumération (réponse identique), jetons hachés à usage unique, limite quotidienne.

## 11. Suivi : mesures, rendez-vous, conseils, rapports, carte d'urgence (phase 4)

À faire valider par un juriste (et, pour le texte santé, par un professionnel de santé). **Rien ici ne vaut conformité.**

- **Carte d'urgence publique.** Une personne qui détient le lien lit, sans compte, ce que le patient a choisi de montrer (allergies, traitements, personnes à prévenir). Base légale, information du patient, durée de validité par défaut et risque de lien transmis ou photographié : à examiner. Lectures journalisées sans adresse IP.
- **Message « hors valeurs ».** Le texte « Cette mesure sort des valeurs données par votre médecin. Contactez-le, ou appelez un proche. » doit être validé par un professionnel. Salissa ne propose ni ne calcule aucun seuil.
- **Partage avec les proches.** Mesures, symptômes et rendez-vous sont partagés droit par droit ; les symptômes suivent `VIEW_MEASURES` : confirmer que ce regroupement est acceptable.
- **Rapports PDF.** Contiennent des données de santé ; conservation 7 jours dans un stockage privé, lien signé de 60 secondes. Durée et base légale à confirmer.
- **Contenus d'exemple.** Les trois fiches fournies sont marquées « contenu d'exemple non validé », sans contenu médical réel, et ne sont pas servies en production. Toute fiche réelle exige un professionnel identifié, une source et une date de révision.
- **Notifications de rendez-vous.** Neutres écran verrouillé ; le praticien et le lieu n'apparaissent que dans l'application et le fichier `.ics`.
- **Lecture à voix haute.** Assurée par le navigateur (voix locale) ; aucun texte n'est envoyé à un service tiers par Salissa.

## 12. Pharmacie : ordonnances, devis, stock (phase 5)

À faire valider par un juriste et un pharmacien responsable. **Rien ici ne vaut conformité.**

- **Ordonnances = données de santé sensibles.** Photos stockées en privé, vues par les seuls pharmaciens de la pharmacie choisie, après prise en charge de la commande, chaque ouverture journalisée et visible du patient. Durée de conservation (90 jours après la fin de la commande) et base légale à confirmer, y compris les obligations propres aux pharmacies.
- **Statut de la pharmacie.** La validation d'une pharmacie par l'administrateur ne vaut pas contrôle de son autorisation d'exercer : la procédure de vérification (licence, pharmacien responsable) est à définir hors application.
- **Équivalents.** Le pharmacien propose, le patient accepte explicitement. Salissa ne vérifie aucune équivalence thérapeutique ; la responsabilité de la substitution et sa réglementation locale sont à examiner.
- **Médicaments non livrables.** La liste est tenue par l'exploitant ; son contenu (stupéfiants, produits à température dirigée, etc.) est à fixer avec un pharmacien. Aucune liste réelle n'est fournie, hormis un exemple de démonstration.
- **Vente de médicaments à distance et livraison.** Cadre légal local à vérifier (autorisation, ordonnance, traçabilité).
- **Prix et devis.** Les prix viennent des pharmacies ; leur conformité aux prix réglementés éventuels n'est pas contrôlée. Mentions obligatoires d'un devis à examiner.
- **Notifications.** Neutres (« Votre commande Salissa a une mise à jour »). Le pharmacien voit le prénom du patient avant la prise en charge, son nom complet après.
- **Données de démonstration.** Pharmacie, stock et prix fictifs, marqués « exemple ».

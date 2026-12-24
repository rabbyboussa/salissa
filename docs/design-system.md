# Design system

Page de validation : `http://localhost:5173/design-system` (uniquement en développement, absente du build de production).

## Principes

- **Texte** : base de 18 px, réglable à 125 % et 150 % (mémorisé sur l'appareil). Police Atkinson Hyperlegible (licence OFL), servie par l'application, sans requête externe.
- **Couleurs** : jetons dans `apps/web/src/styles/tokens.css`, thèmes clair et sombre. Le rouge est réservé aux urgences et aux erreurs. Aucune information n'est portée par la couleur seule : chaque état a une icône **et** un texte.
- **Contrastes** : texte principal ≥ 7:1, autre texte ≥ 4,5:1, bordures et focus ≥ 3:1. Vérifiés par `contrast.spec.ts` (40 assertions, deux thèmes) et par axe dans le navigateur.
- **Zones tactiles** : ≥ 48 px partout, ≥ 64 px pour les actions principales du patient (`BaseButton size="large"`, tuiles).
- **Navigation** : barre du bas (4 entrées maximum, libellés visibles) sur mobile, latérale dès `lg`. Quand le texte est agrandi sur petit écran, la barre passe en grille 2 × 2 plutôt que de déborder.
- **Mouvement** : `prefers-reduced-motion` respecté ; aucun message qui disparaît seul, aucun délai imposé.

## Composants (`apps/web/src/shared/ui`)

`AppIcon`, `BaseButton`, `BaseField` / `BaseInput`, `PinCodeInput`, `BaseCheckbox`, `BaseRadioGroup`, `SegmentedControl`, `BaseCard`, `ActionTile`, `StatusBanner`, `StateView` (chargement, vide, erreur, hors connexion), `StepProgress`, `NavBar` / `AppShell`, `ConfirmDialog`. Les comportements accessibles (clavier, focus, rôles ARIA) viennent de Reka UI.

## Vérifications automatiques

`pnpm --filter @salissa/web test:e2e` : axe (WCAG 2.2 AA) sur clair et sombre, texte à 150 %, mobile 320 px et 360 px, ordinateur ; pas de défilement horizontal ; zones tactiles ; dialogue au clavier ; persistance des préférences ; saisie du code ; un seul onglet actif.

## Limites connues

- Axe ne détecte qu'une partie des problèmes : un essai avec TalkBack et VoiceOver reste à faire par une personne.
- Les textes d'interface sont en français uniquement (structure prête pour le lingala et le kituba).
- Pas encore de bouton « J'ai besoin d'aide » global : il arrive avec la phase 3.

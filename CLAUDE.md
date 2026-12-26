# CLAUDE.md – Constats de visite (PWA)

Prévaut sur `docs/CAHIER-DES-CHARGES.md` (historique). Code et données : `docs/ARCHITECTURE.md`. Mise en ligne et usage : `docs/GUIDE.md`.

## 1. But et exclusions

- Un conseiller en prévention recense ses constats de visite (texte, photos annotées, position sur plan) et génère un rapport Word qu'il finalise lui-même.
- Usage : Chrome Android sur le terrain, Chrome ou Edge sur PC. Interface en français.
- Exclus volontairement :
  - analyse de risques et cotation : elles se font ailleurs ;
  - export PDF : Word est le document final ;
  - comptes, serveur, synchronisation, service tiers : les données restent sur l'appareil.

## 2. Travailler avec l'utilisateur

- Niveau intermédiaire en logique, débutant en web : expliquer pas à pas, en français.
- Avant de coder : proposer l'approche et les risques avec une recommandation, puis **attendre sa validation**.
- Livrer par étapes, chacune testée sur son téléphone avant la suivante.
- En fin d'étape, donner :
  - les commandes expliquées ;
  - des tests à faire, dont un en **mode avion** et un contrôle des données existantes ;
  - les limites connues.

## 3. Décisions (écarts au cahier des charges)

- **Brouillon abandonné** : son numéro est rendu s'il était le dernier réservé. Un constat supprimé ne rend jamais le sien.
- **Masquage immédiat**, même dans un brouillon abandonné ensuite : le RGPD passe avant le brouillon. L'écran rappelle que les anciens .zip ne sont pas masqués.
- **Plans** : l'original n'est jamais réduit, mais l'image du rapport est aplatie à 2400 px pour la mémoire du téléphone.
- **Purge et masquage modifient le projet** : ils remettent le rappel des 2 mois à zéro et exigent un nouvel export avant une purge.
- **Balises vérifiées avant remplissage**, car easy-template-x laisse vide une balise inconnue.
- **Plans sur un écran dédié** (bouton « Plans »), et non dans les paramètres du projet. Ce choix de l'étape 4 n'a pas été présenté comme un écart, mais il a été validé à l'usage.
- **Annotations gardées dans le brouillon** jusqu'à la validation, pour que « Annuler mes modifications » les annule aussi.
- **Nom du rapport** avec la date de la **visite**. `dateRapport` contient la date et l'heure.
- **Modèle personnalisé** : il est stocké par appareil (`settings.modeleRapport`).

## 4. Règles à ne jamais casser

- **Données conservées à chaque mise à jour** :
  - on ajoute une migration à la fin de `MIGRATIONS` (`src/storage/schema.js`), testée, sans jamais modifier une migration existante ;
  - le .zip est versionné (`FORMAT_VERSION`, `migrerFormat`) et un ancien .zip doit rester importable.
- **`storageService` est le seul accès aux données** :
  - pas d'IndexedDB ailleurs, pas de `localStorage` ;
  - les écritures passent par `enTransaction` ;
  - préparer les images **avant** la transaction, car une attente étrangère à IndexedDB la ferme.
- **Hors ligne complet** : aucun CDN, tout est mis en cache par Workbox (`vite.config.js`).
- **Mise à jour** : mode `prompt`, jamais pendant la saisie d'un constat.
- **Adresse fixe** `https://seibz-1.github.io/Inspector-app/` : renommer le dépôt ou le compte rendrait les données locales invisibles. Prévenir l'utilisateur avant.
- **Balises Word** (`STRUCTURE` dans `src/services/rapport/balises.js`) :
  - ne jamais en renommer ni en retirer, cela casserait les modèles personnalisés ;
  - pour en ajouter une : modifier `balises.js` et `donnees.js`, puis écrire un test.
- **Mise en page uniquement dans le modèle** : `donnees.js` prépare, `remplissage.js` remplit.
- **Originale et calque d'annotations conservés.** Le masquage est la seule exception, et il est définitif.
- **Dépôt public** : code et modèle vierge seulement. Aucune donnée de visite, aucun nom réel ni jeton, y compris dans les tests et les propriétés des .docx.
- **Licence** : MIT + Commons Clause v1.0, titulaire SeibZ-1 (`LICENSE`, textes officiels intacts). Toute nouvelle bibliothèque doit avoir une licence compatible.

## 5. Pièges rencontrés

- **Version de l'application** : avec Vite 8, `define` ne change pas le hash et la mise à jour n'était pas détectée. La version est donc lue dans `package.json` (`src/version.js`).
- **Changer la version** dans `package.json` **et** dans les deux champs en tête de `package-lock.json` (oubli constaté une fois).
- **Tests sous Node** : JSZip refuse les `Blob` (passer par `arrayBuffer()`) et easy-template-x refuse les `Uint8Array` (`remplirModele` convertit).
- **Word coupe les balises** en morceaux : `verifierModele` lit chaque paragraphe en entier.
- **Essais Playwright** : recharger jusqu'à ce que le service worker pilote la page ; simuler une mise à jour en remplaçant les fichiers du dossier servi ; arrêter les anciens serveurs de test.
- **Incertain** : après un masquage, l'effacement physique de l'ancienne image sur le disque dépend du navigateur. Non vérifié.

## 6. Commandes et publication

- `npm ci` : installer (versions figées).
- `npm test` : 69 tests à la version 0.5.1.
- `npm run dev` : serveur de développement.
- `npm run build`, puis `npm run preview` : version de production sur le port 4173.
- `npx prettier --write src tests` : mise en forme.
- Publier une version :
  1. travailler sur une branche et changer la version ;
  2. lancer les tests et la construction ;
  3. essayer dans Chromium, hors ligne et en mettant à jour une version précédente qui contient des données ;
  4. pousser ;
  5. l'utilisateur fusionne dans `main` (voir `docs/GUIDE.md`), et GitHub Actions publie ;
  6. sur l'appareil, « Installer maintenant ».

## 7. État actuel

- **Version 0.5.1** : les 5 étapes sont livrées et validées sur téléphone ; la 0.5.1 ajoute la licence.
- Base IndexedDB en version 1 ; format .zip en version 1.
- **Limites** :
  - plans JPG ou PNG seulement ;
  - un plan énorme est refusé sur un téléphone modeste, il n'est jamais réduit ;
  - remplacer l'image d'un plan garde les positions, donc il faut le même cadrage ;
  - le brouillon n'apparaît pas dans le rapport ;
  - éditeur d'annotations sans zoom, et une forme tracée ne se déplace pas ;
  - au-delà d’environ 100 photos, le rapport met plusieurs secondes (estimation, non mesurée) ;
  - effacer les données de Chrome efface tout : le .zip est la seule sauvegarde.
- **Idées reportées** :
  - plans en PDF, zoom dans l'éditeur, déplacement d'une forme, version Capacitor de `storageService`.

## Entretien

- À la fin de chaque évolution, mettre à jour ce fichier, **sans dépasser 2 pages (environ 900 mots)** : condenser plutôt qu'ajouter.
- Ne pas recopier `docs/ARCHITECTURE.md` ni `docs/GUIDE.md` : y renvoyer, et les tenir à jour.
- Après un changement de dépendances, mettre à jour `THIRD-PARTY-NOTICES.md` (bibliothèques présentes dans `dist`, affiché dans Paramètres → Licences).

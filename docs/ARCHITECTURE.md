# Architecture

## Principes

- PWA sans framework (JavaScript moderne en modules), construite avec **Vite**.
- Hors ligne grâce à **vite-plugin-pwa** (Workbox). Tout est mis en cache à la première ouverture ; aucun CDN.
- Mises à jour en mode `prompt` : la nouvelle version attend un clic sur « Mise à jour disponible », et le bandeau est masqué pendant la saisie d'un constat.
- Navigation par `#/…` (compatible GitHub Pages).
- Toutes les données sont dans **IndexedDB**, et **uniquement** via `src/storage/storageService.js`.

## Organisation des fichiers

```
src/
  main.js                 démarrage : base de données, persistance, écrans, service worker
  router.js               navigation (#/...)
  pwa.js                  hors ligne et « Mise à jour disponible »
  persistance.js          demande de stockage persistant
  version.js              numéro de version (lu dans package.json)
  storage/
    schema.js             tables et migrations versionnées (ne jamais modifier une migration publiée)
    storageService.js     SEUL accès aux données (lecture, écriture, suppression)
  services/
    images.js             orientation, compression 1600 px / JPEG 80 %, miniatures
    sauvegarde.js         format .zip : construction et vérification complète avant import
  domain/                 règles sans interface : constantes, tri, dates, noms de fichiers
  ui/                     outils d'affichage : éléments, dialogues, mise en page, bandeaux
  screens/                un fichier par écran
tests/                    tests automatiques (Vitest + fake-indexeddb)
```

## Modèle de données (base `inspector-app`, version 1)

| Table | Contenu |
|---|---|
| `settings` | paramètres généraux (`dernierAuteur`, `triConstats`, plus tard le modèle .docx personnalisé) |
| `projects` | projet, catégories `[{id, nom}]`, `compteurConstats`, `creeLe`, `modifieLe`, `dernierExportZip`, `dernierRapport` |
| `plans` | plans du projet (étape 4) |
| `constats` | `numero`, `creeLe`, `description`, `sousLocalisation`, `categorieId`, `criticite`, `statut`, `position`, `photoIds` |
| `photos` | photos et calque d'annotations (étapes 2 et 5) |
| `media` | images (Blob), séparées pour garder les listes rapides |
| `drafts` | brouillon de constat en cours (un seul par projet) |

### Règles importantes
- `modifieLe` (rappel des 2 mois) est mis à jour par toute écriture sur le projet, ses constats, photos ou plans. Un export ou une consultation ne le modifie pas, et un brouillon non validé non plus.
- `compteurConstats` garde le dernier numéro attribué : un numéro supprimé n'est jamais réutilisé. Exception : un **nouveau** constat abandonné rend son numéro s'il était le dernier attribué.
- Une catégorie supprimée encore utilisée doit être réaffectée dans la **même** transaction, sinon rien n'est modifié.
- Le brouillon est enregistré 0,4 s après chaque saisie et immédiatement quand la page passe en arrière-plan. Le constat réel n'est modifié qu'à la validation.
- Chaque opération d'écriture est une transaction unique, annulée entièrement en cas d'erreur.

## Faire évoluer la base

Ajouter une fonction à la fin de `MIGRATIONS` dans `src/storage/schema.js`, puis ajouter un test dans `tests/storageService.test.js` qui ouvre une base de la version précédente remplie de données et vérifie qu'elles sont conservées.

## Photos (étape 2)

- À l'ajout : orientation EXIF appliquée, réduction à 1600 px sur le grand côté, JPEG 80 %. C'est « l'originale » de l'application. Les métadonnées (dont la position GPS) ne sont pas conservées.
- Une miniature de 320 px est stockée à part pour les listes. Elle n'est pas exportée : elle est recalculée à l'import.
- Une photo ajoutée pendant la saisie appartient au brouillon. Elle passe au constat à la validation et est supprimée si le brouillon est abandonné. Une photo retirée d'un constat existant n'est réellement supprimée qu'à la validation.
- Avant d'ouvrir l'appareil photo ou la galerie, le brouillon est toujours enregistré (et créé si besoin).
- Les légendes « Photo 3.1 », « Photo 3.2 » suivent l'ordre des photos du constat.

## Sauvegarde .zip (format 1)

```
manifest.json   { "format": "inspector-app/projet", "formatVersion": 1, "appVersion", "exporteLe" }
projet.json     { projet, constats, plans, photos }   (annotations comprises)
media/<id>.jpg  photos (originales de l'application) et plans (.jpg ou .png)
```

- Le brouillon en cours n'est pas inclus (l'export le signale).
- Import : tout le fichier est vérifié (structure, numéros uniques, liens, présence et lisibilité de chaque image) **avant** d'écrire quoi que ce soit, puis l'écriture se fait en une seule transaction.
- Si le projet (ou un de ses éléments) existe déjà : copie avec de nouveaux identifiants internes, nom suivi de « (copie) » si le projet existe, numéros de constats inchangés.
- Un format plus récent que celui de l'application est refusé avec un message demandant de mettre l'application à jour. Pour faire évoluer le format : augmenter `FORMAT_VERSION` et ajouter la conversion dans `migrerFormat()`.
- Après un import, `dernierExportZip` = date d'import : la purge est possible sans nouvel export.

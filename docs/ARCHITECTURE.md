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
  domain/                 règles sans interface : constantes, tri, dates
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

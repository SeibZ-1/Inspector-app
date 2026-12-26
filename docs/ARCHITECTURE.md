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
    rapport/
      balises.js          liste des balises reconnues et vérification d'un modèle
      donnees.js          PRÉPARATION des données (aucune mise en page)
      remplissage.js      REMPLISSAGE du modèle avec easy-template-x (preferParagraphLoops)
      modele.js           modèle fourni (public/modele-rapport-de-visite.docx) ou personnalisé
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

## Rapport Word (étape 3)

- Le modèle fourni est `public/modele-rapport-de-visite.docx`, mis en cache pour le mode hors ligne. Un autre modèle peut être chargé depuis **Paramètres** ; il est enregistré sur l'appareil (table `settings`, clé `modeleRapport`).
- Deux étapes séparées : `donnees.js` construit un objet dont les clés sont exactement les balises ; `remplissage.js` remplit le modèle avec easy-template-x 8.1.2 (`preferParagraphLoops: true`). La mise en page est uniquement dans le modèle Word.
- Avant le remplissage, toutes les parties du modèle (corps, en-têtes, pieds de page) sont vérifiées : balise inconnue (avec suggestion), balise hors de sa boucle, balise non fermée ou mal imbriquée, accolade isolée. Les erreurs restantes d'easy-template-x sont traduites en français.
- `dateRapport` = date et heure de génération (JJ/MM/AAAA HH:mm), comme dans l'exemple fourni.
- Images : la photo stockée (1600 px) est insérée telle quelle, avec une taille d'affichage limitée à 300 × 300 px (plans : 600 × 800 px), proportions conservées : elle reste nette à l'impression.
- Nom du fichier : `Rapport de visite - [nom du projet] - [date de la visite AAAA-MM-JJ].docx`.
- Pour ajouter une balise : l'ajouter dans `STRUCTURE` (balises.js) et dans `preparerDonneesRapport` (donnees.js).

## Plans (étape 4)

- Un plan = une entrée de la table `plans` `{id, projectId, nom, ordre, type, largeur, hauteur, mediaId, miniatureId}` ; l'image d'origine (JPG ou PNG) est stockée **telle quelle**, sans réduction, et une miniature à part.
- Si l'appareil ne parvient pas à décoder un plan trop grand, il est refusé avec un message (dimensions indiquées) : aucune réduction silencieuse.
- La position d'un constat est `{planId, x, y}` avec x et y **relatifs** (0 à 1) : indépendante du zoom, de l'écran et d'un remplacement d'image au même cadrage.
- Supprimer un plan ne supprime aucun constat : leur position (et celle du brouillon) est effacée dans la même transaction.
- `ui/visionneusePlan.js` : zoom (pincement, molette, boutons + / −), déplacement au doigt. Une pastille n'est posée que par un **toucher bref et immobile d'un seul doigt** ; un glissé, un pincement ou un appui long ne posent rien. La pastille posée peut être glissée.
- Rapport : chaque plan est aplati (2400 px max) avec les pastilles des constats validés, colorées selon la criticité (les plus critiques au-dessus), puis affiché en 600 × 800 px max. `planConstat` reçoit le nom du plan.
- Sauvegarde .zip : les plans et positions sont inclus ; la miniature du plan est recréée à l'import.

## Annotations et masquage (étape 5)

- `domain/annotations.js` : format du calque vectoriel (ellipse, flèche, trait ; rouge, jaune, vert, bleu ; coordonnées relatives 0 à 1), validation (`normaliserAnnotations`) et dessin (`dessinerAnnotations`, épaisseur proportionnelle à l'image).
- **L'originale et le calque sont toujours conservés.** L'image aplatie (`aplatirPhoto`) n'est produite que pour la visionneuse, la copie téléchargée et le rapport.
- Les annotations modifiées sont gardées dans le brouillon (`donnees.annotations = {photoId: calque}`) et appliquées à la photo par `commitDraft` : « Annuler mes modifications » les annule aussi.
- **Masquage RGPD** (`masquerPhoto` puis `storageService.maskPhoto`) : rectangles noirs incrustés dans les pixels ; l'image et la miniature sont écrasées dans la même transaction, la photo est marquée `masquee`. Seule exception à la conservation de l'originale. Appliqué immédiatement, même pour une photo de brouillon. Le projet est marqué modifié : un nouvel export .zip est exigé avant une purge.
- `ui/editeurPhoto.js` : éditeur plein écran (Pointer Events). Un toucher sans déplacement ne dessine rien ; un deuxième doigt annule le geste en cours.

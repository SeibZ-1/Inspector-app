# Guide pas à pas

Ce guide explique comment mettre l'application en ligne, l'installer sur ton téléphone et ton PC, et (si tu le souhaites) la faire tourner sur ton ordinateur.

**Adresse de l'application : https://seibz-1.github.io/Inspector-app/**

> ⚠️ Les données sont liées à cette adresse exacte. Si le dépôt GitHub ou ton nom d'utilisateur GitHub est renommé, l'adresse change et les projets enregistrés sur tes appareils ne sont plus visibles. Ne renomme rien sans avoir exporté tes projets (.zip, à partir de l'étape 2).

---

## 1. Qui fait quoi

- **Claude** écrit le code sur une branche de travail (`claude/friendly-cray-0kv2np`) et l'envoie sur GitHub.
- **Toi**, tu fusionnes cette branche dans `main`. Dès qu'une modification arrive sur `main`, GitHub lance automatiquement les tests, construit l'application et la publie sur GitHub Pages (fichier `.github/workflows/deploy.yml`).

Tu n'as donc **pas besoin d'installer d'outils** sur ton ordinateur pour mettre en ligne. La partie 6 est facultative.

---

## 2. Activer GitHub Pages (une seule fois)

1. Ouvre https://github.com/SeibZ-1/Inspector-app.
2. Clique sur **Settings** (Paramètres), en haut à droite du dépôt.
3. Dans le menu de gauche, clique sur **Pages**.
4. Dans **Build and deployment → Source**, choisis **GitHub Actions**.

Rien d'autre à régler : il n'y a pas de bouton « Save » pour ce choix.

---

## 3. Mettre en ligne une étape (à chaque étape)

1. Ouvre https://github.com/SeibZ-1/Inspector-app/compare/main...claude/friendly-cray-0kv2np
   (page qui compare `main` et la branche de travail).
2. Clique sur **Create pull request**, puis encore sur **Create pull request**.
3. Relis si tu veux la liste des fichiers modifiés, puis clique sur **Merge pull request** puis **Confirm merge**.
4. Va dans l'onglet **Actions** du dépôt : une tâche « Mise en ligne » démarre. Attends la coche verte ✅ (1 à 2 minutes).
   - Croix rouge ❌ : clique dessus pour voir l'étape en erreur et transmets-moi le message. L'ancienne version reste en ligne.
5. Ouvre https://seibz-1.github.io/Inspector-app/.

---

## 4. Installer l'application sur Android (Chrome)

1. Avec une connexion Internet, ouvre **Chrome** et va sur https://seibz-1.github.io/Inspector-app/.
2. Attends le message « Application prête à fonctionner hors ligne ». Tout est alors enregistré sur le téléphone.
3. Menu **⋮** (en haut à droite) → **Ajouter à l'écran d'accueil** → **Installer** (sur certains téléphones : directement **Installer l'application**).
4. Lance l'application depuis son icône **Constats** sur l'écran d'accueil.

Une fois installée, l'application obtient en général le « stockage persistant ». Si l'accueil affiche **« Stockage non garanti »**, ferme complètement l'application puis rouvre-la depuis l'icône. Si le message reste, les données fonctionnent quand même, mais pense à exporter tes projets régulièrement (à partir de l'étape 2).

**À ne pas faire :**
- vider les données de Chrome (Paramètres → Applications → Chrome → Stockage → Effacer les données) : cela **efface aussi les projets** ;
- désinstaller l'application en cochant l'effacement des données.

## 5. Installer l'application sur PC (Chrome ou Edge)

1. Ouvre https://seibz-1.github.io/Inspector-app/.
2. Dans la barre d'adresse, clique sur l'icône **Installer** (petit écran avec une flèche), ou menu **⋮ / …** → **Installer Constats de visite**.
3. L'application s'ouvre dans sa propre fenêtre et apparaît dans le menu Démarrer.

⚠️ Les données d'un PC et d'un téléphone sont **séparées** : il n'y a pas de synchronisation. Le passage de l'un à l'autre se fera par export et import .zip (étape 2).

### Mises à jour

Quand une nouvelle version est publiée, un bandeau **« Mise à jour disponible »** apparaît (jamais pendant la saisie d'un constat). Clique sur **Installer maintenant** : la page se recharge et tes données sont conservées. Si tu ignores le bandeau, la nouvelle version s'installera à une prochaine ouverture complète de l'application.

---

## 5 bis. Sauvegarder et transférer un projet (.zip)

- **Exporter** : page du projet → **Éditer le projet** → **Exporter le projet (.zip)**.
  - **Télécharger** enregistre le fichier dans le dossier **Téléchargements** (application « Fichiers » sur Android).
  - **Partager…** (Android) permet de l'envoyer directement vers Google Drive, une messagerie, etc.
- **Importer** : accueil → **Importer un projet (.zip)** → choisis le fichier. S'il existe déjà sur l'appareil, une copie « (copie) » est créée ; rien n'est jamais remplacé.
- **Passer du téléphone au PC** : exporte sur le téléphone, transfère le fichier (Drive, câble USB, e-mail), puis importe-le sur le PC.
- **Purger les photos** : possible seulement après un export, si le projet n'a pas été modifié depuis. Garde le fichier .zip tant que tu peux avoir besoin des photos.

## 5 ter. Rapport Word et modèle

- **Générer** : page du projet → **Générer le rapport** → choisis l'ordre des constats → **Générer** → **Télécharger** (ou **Partager…**). Ouvre ensuite le fichier dans Word pour le finaliser.
- **Modifier la mise en page** : accueil → icône **Paramètres** (en haut à droite) → **Télécharger le modèle actuel**. Modifie-le dans Word (textes, styles, logo, couleurs…) en gardant les balises entre accolades, par exemple `{nomProjet}`, puis **Charger un autre modèle (.docx)**. Le modèle est vérifié : une faute de frappe dans une balise est signalée, avec une suggestion, et le modèle n'est pas accepté.
  - Astuce Word : tape une balise d'un seul geste, sans la modifier au milieu, pour éviter que Word la découpe (la vérification le gère, mais c'est plus sûr).
  - La liste des balises disponibles se trouve dans **Paramètres → Balises disponibles**.
- **Revenir au modèle fourni** : Paramètres → **Revenir au modèle fourni**.
- Le modèle personnalisé est enregistré sur l'appareil : il faut le charger séparément sur le téléphone et sur le PC.

## 5 quater. Plans

- **Ajouter un plan** : page du projet → **Plans** → **Ajouter un plan** → choisis une image JPG ou PNG (un PDF doit d'abord être converti en image, par exemple avec une capture ou un export depuis le PC) → donne-lui un nom.
- **Ordre, nom, image, suppression** : boutons sous chaque plan (flèches, crayon, image, poubelle). Supprimer un plan ne supprime jamais les constats : ils deviennent « Non localisé sur un plan ».
- **Placer un constat** : dans le constat → **Placer sur un plan** → zoome avec deux doigts, déplace-toi en glissant, puis **touche brièvement** l'endroit → **Valider la position**. Tu peux faire glisser la pastille ou toucher ailleurs pour corriger. La position est enregistrée avec le reste du constat (bouton **Enregistrer le constat**).
- **Consulter** : Plans → touche l'aperçu d'un plan → touche une pastille pour ouvrir le constat.

## 5 quinquies. Annoter et masquer les photos

- **Annoter** : sous la photo, icône pinceau → choisis Ellipse, Flèche ou Trait et une couleur → dessine au doigt. **Annuler** retire le dernier tracé, **Réinitialiser** efface tout → **Enregistrer les annotations**. Elles restent modifiables à tout moment ; la photo d'origine n'est jamais modifiée. Comme le reste du constat, elles sont confirmées par **Enregistrer le constat**.
- **Masquer (visage, plaque)** : icône rectangle → trace un ou plusieurs rectangles noirs → **Appliquer le masquage…** → coche la case → **Masquer définitivement**. C'est **irréversible** et immédiat : la version non masquée est supprimée de l'application et ne sera jamais dans un .zip ni un rapport.
  - Pense à supprimer la photo d'origine de la **galerie du téléphone** si tu l'as prise avec l'appareil photo.
  - Si tu avais déjà exporté le projet en .zip (ou téléchargé une copie), ces fichiers contiennent encore la version non masquée : supprime-les et refais l'export.
- Les copies téléchargées et le rapport Word montrent la photo **avec** ses annotations.

## 6. (Facultatif) Faire tourner l'application sur ton PC

Utile seulement si tu veux modifier le code ou tester avant de mettre en ligne.

### 6.1 Installer les outils (une fois)

1. **Git** (gestion des versions) : https://git-scm.com/download/win → installe avec les options par défaut.
2. **Node.js 22 LTS** (exécute les outils de construction) : https://nodejs.org → bouton « LTS » → installe avec les options par défaut.
3. **Visual Studio Code** (éditeur) : https://code.visualstudio.com.

Vérifie dans un terminal (menu Démarrer → « Terminal » ou « PowerShell ») :

```bash
git --version
```

```bash
node --version
```

Chacune doit afficher un numéro de version (pour Node : v22.x).

### 6.2 Récupérer le code

```bash
git clone https://github.com/SeibZ-1/Inspector-app.git
```
Télécharge le dépôt dans un dossier `Inspector-app`.

```bash
cd Inspector-app
```
Entre dans ce dossier.

```bash
npm ci
```
Installe les bibliothèques exactes listées dans `package-lock.json`, dans le dossier `node_modules` (non envoyé sur GitHub).

### 6.3 Commandes utiles

```bash
npm run dev
```
Lance l'application en mode développement sur http://localhost:5173/Inspector-app/. Elle se recharge à chaque modification. Le mode hors ligne est désactivé dans ce mode. `Ctrl + C` pour arrêter.

```bash
npm test
```
Lance les tests automatiques (stockage, migrations, tri, dates).

```bash
npm run build
```
Construit la version finale dans le dossier `dist`.

```bash
npm run preview
```
Sert la version construite sur http://localhost:4173/Inspector-app/, avec le mode hors ligne, comme en ligne.

Pour récupérer plus tard les dernières modifications :

```bash
git pull
```

---

## 7. Modifier le numéro de version

Le numéro affiché en bas de l'accueil vient du champ `"version"` de `package.json`. Claude l'augmente à chaque étape.

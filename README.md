# Inspector-app : constats de visite des lieux de travail

Application web installable (PWA), qui fonctionne hors ligne. Elle sert à recenser les situations constatées lors des visites de lieux de travail (texte, photos annotées, position sur plan), puis à générer un rapport Word.

**Adresse : https://seibz-1.github.io/Inspector-app/**

Toutes les données restent **sur l'appareil**. Il n'y a ni compte, ni serveur, ni synchronisation.

## Installer sur un smartphone Android

1. Avec une connexion Internet, ouvre **Chrome** et va à l'adresse ci-dessus.
2. Attends le message **« Application prête à fonctionner hors ligne. »**.
3. Menu **⋮** (en haut à droite) → **Ajouter à l'écran d'accueil** → **Installer**. Sur certains téléphones, l'option s'appelle directement **Installer l'application**.
4. Lance l'application depuis son icône **Constats**. Elle fonctionne ensuite sans réseau, y compris pour générer le rapport Word.

Si l'accueil affiche **« Stockage non garanti »**, ferme complètement l'application, puis rouvre-la depuis l'icône. Si le message persiste, tout fonctionne quand même, mais exporte tes projets régulièrement.

## Utiliser depuis un PC (Chrome ou Edge)

1. Ouvre l'adresse ci-dessus.
2. Clique sur l'icône **Installer** dans la barre d'adresse, ou passe par le menu **⋮ / …** → **Installer**.
3. L'application s'ouvre dans sa propre fenêtre et apparaît dans le menu Démarrer.

On peut aussi l'utiliser directement dans un onglet, sans l'installer.

## Passer du téléphone au PC

Le téléphone et le PC ont chacun leurs **propres données**, sans synchronisation. Pour transférer un projet :

1. **Sur le téléphone** : ouvre le projet → **Éditer le projet** → **Exporter le projet (.zip)** → **Télécharger** ou **Partager…** (Drive, messagerie…).
2. **Sur le PC** : à l'accueil, **Importer un projet (.zip)**. Si le projet existe déjà, une copie est créée : rien n'est jamais écrasé.
3. Génère le rapport depuis le PC (**Générer le rapport**), puis finalise-le dans Word.

Le modèle Word personnalisé, s'il y en a un, se charge séparément sur chaque appareil (**Paramètres**, icône en haut à droite de l'accueil).

## Mises à jour

Quand une nouvelle version est publiée, le bandeau **« Mise à jour disponible »** apparaît. Il ne s'affiche jamais pendant la saisie d'un constat. Clique sur **Installer maintenant** : tes données sont conservées.

## À ne pas faire

- **Vider les données de Chrome ou d'Edge**, ou désinstaller l'application en effaçant ses données : tous les projets de l'appareil sont alors effacés.
- **Compter sur l'appareil comme seule sauvegarde** : le fichier .zip exporté est la seule sauvegarde.

## Pour aller plus loin

- **Utilisation détaillée** (photos, plans, annotations, masquage, rapport), **mise en ligne** et **commandes** : [docs/GUIDE.md](docs/GUIDE.md)
- **Organisation du code** : [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- **Contexte et règles pour faire évoluer l'application** : [CLAUDE.md](CLAUDE.md)

Ce dépôt ne contient que le code et le modèle Word vierge, **jamais de données de visite**.

## Licence

Licence MIT, complétée par la condition « Commons Clause » v1.0. En résumé :

- l'utilisation, la copie et la modification sont **gratuites** ;
- la **vente est interdite**, y compris celle d'un service dont la valeur vient essentiellement de l'application ;
- l'application est fournie **sans aucune garantie**.

Ce résumé n'a pas de valeur juridique : **seul le texte du fichier [LICENSE](LICENSE) fait foi**. Les licences des bibliothèques intégrées sont dans [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md), et consultables dans l'application (**Paramètres → Licences**).

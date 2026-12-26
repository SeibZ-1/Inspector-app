> **Document historique.** Cahier des charges de départ, conservé tel quel. Plusieurs points ont été précisés ou modifiés pendant le développement : **`CLAUDE.md` prévaut** en cas de différence.
> Le modèle vierge mentionné ci-dessous est `public/modele-rapport-de-visite.docx`. L'exemple de rapport rempli n'est pas dans le dépôt.

# Contexte et objectif
Je suis conseiller en prévention. Je veux une application pour **recenser les situations constatées** lors de mes visites de lieux de travail : texte, photos annotées, position sur plan. Elle génère ensuite un **rapport Word (.docx)** à partir du modèle joint, que je finalise moi-même dans Word.

**Hors périmètre, à ne pas ajouter :**
- aucune analyse de risques ni calcul de cotation (probabilité, gravité, etc.) : cela se fait ailleurs ;
- aucun export PDF ;
- aucun compte utilisateur, serveur, synchronisation ou service en ligne tiers.

**Fichiers joints :**
- `Modele rapport de visite.docx` : modèle à balises, à utiliser tel quel ;
- `Exemple de rapport rempli.docx` : résultat attendu, avec des données fictives.

# Contraintes techniques

## Application
- **PWA pure**, mobile-first et responsive, interface en **français**.
- Cibles : Chrome sur Android (terrain), Chrome et Edge sur PC (bureau).
- **Hors ligne complet dès l'étape 1** : après la première ouverture, tout fonctionne sans réseau, y compris la génération du rapport Word. Toutes les bibliothèques, polices, icônes et le modèle Word sont intégrés à l'application ; aucun chargement depuis un CDN.
- Hébergement : **GitHub Pages** (HTTPS), adresse fixée dès l'étape 1. Les données locales sont liées à cette adresse : préviens-moi avant tout changement qui la modifierait.
- Le dépôt ne contient que le code et le modèle vierge, jamais de données de visite.

## Stockage
- Toutes les données sont dans **IndexedDB**. Ne pas utiliser `localStorage`.
- Demander le stockage persistant (`navigator.storage.persist()`) et afficher un avertissement clair s'il est refusé.
- **Module `storageService` obligatoire** : toute lecture, écriture ou suppression de données et de médias passe par lui. Le reste de l'application n'accède jamais directement à IndexedDB, afin de pouvoir remplacer ce module plus tard (Capacitor, par exemple).
- Afficher l'espace utilisé (`navigator.storage.estimate()` si disponible) et gérer le dépassement de quota avec un message clair, sans perdre la saisie en cours.

## Mises à jour
- Une mise à jour de l'application **conserve toujours les données existantes**. Le schéma de la base est versionné, avec des migrations testées.
- Une nouvelle version est signalée par un message « Mise à jour disponible » et ne s'installe jamais pendant la saisie d'un constat.

## Mon niveau
Intermédiaire en logique et informatique, débutant en développement web. Explique **pas à pas** l'installation des outils, chaque commande, la mise en ligne et l'installation de la PWA sur smartphone et PC.

# Écrans et fonctionnalités

## 1. Accueil : projets en cours
- Liste des projets : nom, localisation, nombre de constats, date de dernière modification.
- Il n'y a **pas de statut « terminé » ni d'archivage** : une fois le rapport Word exporté, je supprime le projet depuis sa page.
- Si un projet n'a pas été modifié depuis **2 mois**, sa carte passe en rouge avec la mention **« Projet inutilisé. À supprimer ? »**. C'est un simple rappel : aucune suppression automatique. Seule une modification du projet, de ses constats, photos ou plans remet le délai à zéro ; une consultation ou un export ne compte pas.
- Boutons **« Nouveau projet »** et **« Importer un projet (.zip) »**.

## 2. Paramètres du projet
Champs :
- **Nom du projet** (obligatoire)
- **Localisation**
- **Date de la visite** (aujourd'hui par défaut, modifiable)
- **Auteur** (prérempli avec le dernier auteur encodé)
- **Participants** (texte multiligne)
- **Description / contexte** (texte multiligne)

**Plans des lieux :**
- **Plusieurs plans par projet** (ex. parking à deux niveaux), chacun avec un nom modifiable : ajout, renommage, remplacement, suppression, ordre.
- Import en JPG ou PNG. La limite de 1600 px des photos **ne s'applique pas aux plans** : conserver la résolution d'origine. Si l'appareil ne peut pas afficher une image trop grande, l'indiquer clairement au lieu de la réduire silencieusement.
- La suppression ou le remplacement d'un plan qui porte des pastilles demande une confirmation indiquant le nombre de constats concernés. Une suppression retire leur position, jamais les constats.

**Catégories de risques :**
- Ajout, renommage, suppression. Proposer une courte liste de départ modifiable.
- Chaque catégorie a un `id` unique. Un renommage s'applique automatiquement aux constats liés.
- La suppression d'une catégorie utilisée oblige à choisir une catégorie de réaffectation, ou à annuler.

**Actions :**
- **« Exporter le projet (.zip) »** : sauvegarde complète (données, plans, photos originales, annotations).
- **« Purger les photos locales »** : supprime les photos et leurs annotations, conserve les textes et les plans. L'action est **bloquée** tant qu'aucun export .zip n'a été fait depuis la dernière modification du projet ; le bouton est alors désactivé et la raison affichée. Une fois débloquée, elle demande de confirmer que le fichier .zip est bien enregistré et rappelle que les prochains rapports ne contiendront plus ces photos.
- **« Supprimer le projet »** : confirmation explicite, puis suppression du projet, des constats et de tous les médias. Rappeler si aucun rapport Word n'a été généré depuis la dernière modification.

## 3. Page du projet
- En-tête : nom, localisation, date de visite, accès aux plans, bouton **« Éditer le projet »**.
- Tri des constats par **numéro**, **catégorie** ou **criticité** (du plus critique au plus faible).
- Cartes de constat : numéro, miniature, extrait de la description, sous-localisation, catégorie, badge de criticité, statut, date et heure.
- Un clic ouvre le constat pour le consulter, le modifier ou le supprimer.
- Barre fixe en bas : **« + Nouveau constat »** et **« Générer le rapport »**.

## 4. Formulaire de constat
- **Numéro automatique** par projet, à partir de 1. Un numéro supprimé n'est **jamais réattribué** et les autres ne changent pas (compteur enregistré dans le projet).
- **Date et heure** de création automatiques (JJ/MM/AAAA HH:mm).
- **Description** (multiligne) et **sous-localisation** (texte libre).
- **Position** : choix du plan, zoom et déplacement au doigt, puis pose d'une pastille portant le numéro du constat. Déplaçable et supprimable. Coordonnées enregistrées en valeurs relatives (0 à 1), indépendantes de la taille d'affichage. Un déplacement ou un zoom ne doit pas poser de pastille par erreur.
- **Catégorie de risque** : liste du projet.
- **Criticité**, choisie manuellement : **Critique** (rouge), **Élevé** (orange), **Moyen** (jaune), **Faible** (vert). Toujours afficher le libellé en plus de la couleur.
- **Statut** : **À traiter**, **En cours**, **Clôturé**.

**Enregistrement automatique du brouillon :**
- Chaque modification est enregistrée automatiquement, et **obligatoirement avant l'ouverture de l'appareil photo ou de la galerie**, car Android peut fermer la page à ce moment.
- Au retour ou à la réouverture, proposer « Reprendre le brouillon » ou « Abandonner ». Lors de la modification d'un constat existant, la version enregistrée reste intacte jusqu'à validation.
- **« Enregistrer le constat »** valide et ramène à la page du projet. **« Supprimer le constat »** demande une confirmation.

## 5. Photos et annotations
- Deux boutons distincts : **« Prendre une photo »** (`capture="environment"`) et **« Choisir dans la galerie »** (sélection multiple).
- À l'ajout : orientation corrigée, puis compression à **1600 px maximum** sur le grand côté, JPEG à environ 80 %. Cette image compressée constitue « l'originale » de l'application.
- Actions : annoter, masquer une zone, télécharger une copie, supprimer.
- **Éditeur d'annotations** (Pointer Events, doigt et souris) : ellipse, flèche, trait à main levée ; rouge, jaune, vert, bleu ; Annuler et Réinitialiser.
- **Toujours conserver l'originale et le calque vectoriel**, sans poser de question. Les annotations restent modifiables ; l'image aplatie n'est produite que pour le rapport et le téléchargement.
- **Masquage (RGPD)** : outil séparé pour rendre méconnaissable un visage ou une plaque, par un aplat opaque. Après confirmation, il modifie **définitivement** l'image stockée. C'est la seule exception à la conservation de l'originale : aucune version non masquée ne doit subsister dans l'application ni dans le .zip. Prévenir que la photo d'origine peut encore se trouver dans la galerie du téléphone.

## 6. Export et import .zip
- Le .zip contient un numéro de version de format, pour rester importable après une mise à jour.
- Si le projet existe déjà, l'import **crée une copie** : nouveaux identifiants internes, nom suivi de « (copie) », numéros de constats inchangés. **Jamais de fusion ni de remplacement.**
- Vérifier le fichier avant l'import. Un fichier invalide ou un import interrompu ne modifie rien.

## 7. Rapport Word
- Seule option : l'ordre de tri des constats (numéro, catégorie, criticité).
- Remplir le modèle joint avec **`easy-template-x`** et l'option `preferParagraphLoops: true` (le modèle a été testé avec cette bibliothèque, version 8.1.2). Ne pas recréer la mise en page dans le code.
- Séparer clairement la préparation des données et le remplissage, afin que je puisse modifier le modèle dans Word sans toucher au code. Permettre aussi de charger un autre modèle .docx depuis les paramètres généraux.
- Si une balise est inconnue ou mal fermée, afficher un message compréhensible.
- Nom du fichier : `Rapport de visite - [nom du projet] - [AAAA-MM-JJ].docx`, sans caractères interdits.

**Données attendues par le modèle :**

| Niveau | Balises |
|---|---|
| Projet | `nomProjet`, `localisation`, `dateVisite`, `auteur`, `participants`, `description`, `dateRapport` |
| Synthèse | `nbConstats`, `nbCritique`, `nbEleve`, `nbMoyen`, `nbFaible` |
| Conditions (vrai/faux) | `aConstats`, `aucunConstat`, `aPlans` |
| Boucle `plans` | `nomPlan`, `imagePlan` (plan aplati avec ses pastilles) |
| Boucle `constats` | `numero`, `sousLocalisation`, `aSousLocalisation`, `categorie`, `estCritique`, `estEleve`, `estMoyen`, `estFaible`, `statut`, `dateConstat`, `planConstat`, `descriptionConstat`, `aPhotos` |
| Boucle `lignesPhotos`, dans chaque constat | `photoGauche`, `legendeGauche`, `photoDroite`, `legendeDroite` |

- Les photos vont par deux. Si leur nombre est impair, `photoDroite` et `legendeDroite` sont vides. Légendes : « Photo 3.1 », « Photo 3.2 ».
- `planConstat` contient le nom du plan, ou « Non localisé sur un plan ».
- Dimensions maximales dans le document, proportions conservées : photos 300 × 300 px ; plans 600 × 800 px. Les images insérées gardent une définition supérieure pour rester nettes à l'impression.
- Couleur des pastilles selon la criticité, chiffre contrasté, taille lisible une fois le plan réduit sur une page A4.

# Exigences UX et qualité
- Interface sobre et contrastée, lisible en extérieur ; zones tactiles d'au moins 44 px, usage à une main.
- Messages d'erreur clairs en français.
- Aucune perte de données au rechargement, à la fermeture ou en cas de batterie vide, au-delà des dernières secondes de saisie.

# Méthode de travail
Ne génère pas tout le code d'un bloc. **Commence par** proposer l'architecture (outils, bibliothèques, modèle de données, structure de `storageService`), signale les contradictions ou risques que tu vois dans ce cahier des charges, puis **attends ma validation** avant d'écrire le code.

Étapes, chacune mise en ligne et testée sur mon téléphone avant la suivante :

1. **Socle** : PWA installable et hors ligne, mise en ligne sur GitHub Pages, `storageService`, projets, catégories, constats, brouillon automatique, tri, rappel des 2 mois.
2. **Photos et sauvegarde** : prise de vue, galerie, compression, téléchargement, export/import .zip, purge.
3. **Rapport Word** à partir du modèle joint (encore sans plans ni annotations).
4. **Plans** : plusieurs plans, zoom, pastilles, intégration au rapport.
5. **Annotations et masquage**, intégration au rapport.

À la fin de chaque étape, fournis :
- les commandes à lancer, expliquées ;
- une courte liste de tests à faire moi-même, dont un essai **en mode avion** et une vérification que les données de l'étape précédente sont toujours présentes ;
- les limites connues.

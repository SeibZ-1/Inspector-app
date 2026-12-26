// Actions de sauvegarde : exporter un projet (.zip), l'importer, purger ses photos.
import { storageService as st } from '../storage/storageService.js';
import { construireZip, lireZip, nomFichierZip, ImportError } from '../services/sauvegarde.js';
import { verifierImage, creerMiniature } from '../services/images.js';
import { h } from '../ui/dom.js';
import { dialogue, confirmer, informer, afficherErreur, attente, toast } from '../ui/dialog.js';
import { bandeau } from '../ui/layout.js';
import { telecharger, partager, partageDisponible, choisirFichiers } from '../ui/fichiers.js';
import { taille } from '../domain/format.js';
import { VERSION_APP } from '../version.js';

/**
 * Exporte le projet en .zip (données, plans, photos originales, annotations).
 * @returns {Promise<boolean>} vrai si le fichier a été téléchargé ou partagé
 */
export async function exporterProjet(projectId) {
  const att = attente('Préparation de la sauvegarde…');
  let blob;
  let extraction;
  try {
    extraction = await st.extractProject(projectId);
    att.message(`Compression de ${extraction.medias.length} image(s)…`);
    blob = await construireZip(extraction, { appVersion: VERSION_APP });
  } catch (e) {
    att.fermer();
    await afficherErreur(e, 'Export impossible');
    return false;
  }
  att.fermer();

  const nom = nomFichierZip(extraction.projet);
  const peutPartager = partageDisponible(blob, nom);
  const choix = await dialogue({
    titre: 'Sauvegarde prête',
    contenu: [
      h('p', {}, h('strong', {}, nom)),
      h(
        'p',
        {},
        `${extraction.constats.length} constat(s), ${extraction.photos.length} photo(s), ${extraction.plans.length} plan(s) – ${taille(blob.size)}.`,
      ),
      extraction.aBrouillon
        ? bandeau('alerte', 'Un brouillon de constat non validé n’est pas inclus dans cette sauvegarde.')
        : null,
      h(
        'p',
        { class: 'aide' },
        peutPartager
          ? '« Télécharger » enregistre le fichier dans Téléchargements. « Partager » permet de l’envoyer vers Drive, une messagerie…'
          : 'Le fichier sera enregistré dans le dossier Téléchargements.',
      ),
    ],
    boutons: [
      { texte: 'Annuler', valeur: null },
      peutPartager ? { texte: 'Partager…', valeur: 'partager' } : null,
      { texte: 'Télécharger', valeur: 'telecharger', variante: 'primaire' },
    ].filter(Boolean),
  });
  if (!choix) return false;
  try {
    if (choix === 'partager') {
      if (!(await partager(blob, nom))) return false;
    } else {
      telecharger(blob, nom);
    }
    await st.markExported(projectId, 'zip');
    toast('Sauvegarde .zip enregistrée');
    return true;
  } catch (e) {
    await afficherErreur(e, 'Export impossible');
    return false;
  }
}

/**
 * Importe un projet depuis un .zip. Le fichier est entièrement vérifié avant tout enregistrement.
 * @returns {Promise<object|null>} le projet créé, ou null
 */
export async function importerProjet() {
  const [fichier] = await choisirFichiers({ accept: '.zip,application/zip,application/x-zip-compressed' });
  if (!fichier) return null;
  const att = attente('Vérification du fichier…');
  let donnees;
  try {
    donnees = await lireZip(fichier, { verifierImage, creerMiniature, progression: att.message });
  } catch (e) {
    att.fermer();
    await informer(
      'Import impossible',
      e instanceof ImportError ? e.message : 'Le fichier n’a pas pu être lu : ' + (e?.message || e),
    );
    return null;
  }
  att.fermer();

  const existant = await st.getProject(donnees.projet.id);
  const nbPhotos = donnees.photos.length;
  const ok = await confirmer(
    'Importer ce projet ?',
    [
      h('p', {}, h('strong', {}, donnees.projet.nom)),
      h('p', {}, `${donnees.constats.length} constat(s), ${nbPhotos} photo(s), ${donnees.plans.length} plan(s).`),
      existant
        ? bandeau(
            'info',
            'Ce projet existe déjà sur cet appareil. Une COPIE sera créée sous le nom « ',
            `${donnees.projet.nom} (copie)`,
            ' ». Le projet existant ne sera pas modifié.',
          )
        : null,
    ],
    { oui: 'Importer' },
  );
  if (!ok) return null;

  const att2 = attente('Enregistrement du projet…');
  try {
    const projet = await st.importProject(donnees);
    att2.fermer();
    toast('Projet importé');
    return projet;
  } catch (e) {
    att2.fermer();
    await afficherErreur(e, 'Import impossible (rien n’a été modifié)');
    return null;
  }
}

/**
 * Purge les photos du projet après confirmation.
 * @returns {Promise<boolean>} vrai si la purge a eu lieu
 */
export async function purgerPhotos(projectId) {
  const projet = await st.getProject(projectId);
  if (!st.purgeAutorisee(projet)) {
    await informer(
      'Purge impossible',
      'Exportez d’abord le projet (.zip) : aucun export n’a été fait depuis la dernière modification.',
    );
    return false;
  }
  const n = await st.countPhotos(projectId);
  if (n === 0) {
    await informer('Aucune photo', 'Ce projet ne contient aucune photo.');
    return false;
  }
  const caseZip = h('input', { type: 'checkbox', id: 'confirm-zip' });
  const erreur = h('p', { class: 'erreur-champ', role: 'alert' });
  const ok = await dialogue({
    titre: 'Purger les photos locales ?',
    contenu: [
      h(
        'p',
        {},
        `${n} photo(s) et leurs annotations seront supprimées de cet appareil. Les textes et les plans sont conservés.`,
      ),
      bandeau('alerte', 'Les prochains rapports Word de ce projet ne contiendront plus ces photos.'),
      h(
        'label',
        { class: 'case', for: 'confirm-zip' },
        caseZip,
        'J’ai vérifié que le fichier .zip de ce projet est bien enregistré.',
      ),
      erreur,
    ],
    boutons: [
      { texte: 'Annuler', valeur: false },
      {
        texte: 'Purger les photos',
        valeur: true,
        variante: 'danger',
        avant: () => {
          if (caseZip.checked) return true;
          erreur.textContent = 'Cochez la case pour confirmer que la sauvegarde .zip est enregistrée.';
          return false;
        },
      },
    ],
  });
  if (!ok) return false;
  try {
    await st.purgePhotos(projectId);
    toast('Photos purgées');
    return true;
  } catch (e) {
    await afficherErreur(e, 'Purge impossible');
    return false;
  }
}

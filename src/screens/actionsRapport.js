// Action « Générer le rapport » : choix du tri, préparation des données, remplissage du modèle.
import { storageService as st } from '../storage/storageService.js';
import { preparerDonneesRapport, ajuster, TAILLE_PLAN } from '../services/rapport/donnees.js';
import { aplatirPlan, aplatirPhoto } from '../services/images.js';
import { pastillesDuPlan } from '../ui/planPleinEcran.js';
import { remplirModele, nomFichierRapport, ModeleError } from '../services/rapport/remplissage.js';
import { chargerModele } from '../services/rapport/modele.js';
import { h } from '../ui/dom.js';
import { dialogue, informer, afficherErreur, attente, toast } from '../ui/dialog.js';
import { bandeau } from '../ui/layout.js';
import { telecharger, partager, partageDisponible } from '../ui/fichiers.js';
import { TRIS } from '../domain/constants.js';
import { taille } from '../domain/format.js';
import { aller } from '../router.js';

const TYPE_DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

/** Demande l'ordre des constats (seule option du rapport). */
async function choisirTri(triParDefaut, aBrouillon) {
  let choix = triParDefaut;
  const radios = TRIS.map((t) =>
    h(
      'label',
      { class: 'case' },
      h('input', {
        type: 'radio',
        name: 'tri-rapport',
        value: t.id,
        checked: t.id === triParDefaut,
        onchange: () => (choix = t.id),
      }),
      `Par ${t.label.toLowerCase()}`,
    ),
  );
  const ok = await dialogue({
    titre: 'Générer le rapport Word',
    contenu: [
      h('fieldset', { class: 'champ' }, h('legend', {}, 'Ordre des constats'), radios),
      aBrouillon ? bandeau('alerte', 'Un brouillon de constat non validé ne figurera pas dans le rapport.') : null,
    ],
    boutons: [
      { texte: 'Annuler', valeur: false },
      { texte: 'Générer', valeur: true, variante: 'primaire' },
    ],
  });
  return ok ? choix : null;
}

/** Photos des constats : { donnees, type, largeur, hauteur } par id. */
async function chargerPhotos(constats, progression) {
  const photos = new Map();
  const ids = constats.flatMap((c) => c.photoIds ?? []);
  let n = 0;
  for (const meta of await st.getPhotos(ids)) {
    progression(`Préparation des photos (${++n}/${ids.length})…`);
    const originale = await st.getPhotoBlob(meta.id);
    if (!originale) continue;
    // Image aplatie (photo + annotations), produite uniquement pour le rapport
    const blob = await aplatirPhoto(originale, meta.annotations);
    photos.set(meta.id, {
      donnees: await blob.arrayBuffer(),
      type: blob.type || meta.type,
      largeur: meta.largeur,
      hauteur: meta.hauteur,
    });
  }
  return photos;
}

/** Plans aplatis avec les pastilles des constats validés. */
async function chargerPlans(projectId, constats, progression) {
  const plans = await st.listPlans(projectId);
  const resultat = [];
  for (const [i, pl] of plans.entries()) {
    progression(`Préparation des plans (${i + 1}/${plans.length})…`);
    const blob = await st.getPlanBlob(pl.id);
    if (!blob) continue;
    const { width } = ajuster(pl.largeur, pl.hauteur, TAILLE_PLAN);
    let img;
    try {
      img = await aplatirPlan(blob, pastillesDuPlan(constats, pl.id), { largeurAffichee: width });
    } catch (e) {
      throw new Error(`Plan « ${pl.nom} » : ${e.message}`);
    }
    resultat.push({
      id: pl.id,
      nom: pl.nom,
      image: { donnees: await img.blob.arrayBuffer(), type: img.type, largeur: img.largeur, hauteur: img.hauteur },
    });
  }
  return resultat;
}

export async function genererRapport(projectId, triParDefaut = 'numero') {
  const brouillon = await st.getDraft(projectId);
  const tri = await choisirTri(triParDefaut, !!brouillon);
  if (!tri) return;

  const att = attente('Préparation des données…');
  let blob;
  let projet;
  try {
    projet = await st.getProject(projectId);
    const constats = await st.listConstats(projectId);
    const photos = await chargerPhotos(constats, att.message);
    const plans = await chargerPlans(projectId, constats, att.message);
    att.message('Chargement du modèle Word…');
    const modele = await chargerModele();
    att.message('Remplissage du modèle…');
    const donnees = preparerDonneesRapport({ projet, constats, tri, photos, plans });
    blob = new Blob([await remplirModele(modele.donnees, donnees)], { type: TYPE_DOCX });
  } catch (e) {
    att.fermer();
    if (e instanceof ModeleError) {
      const ok = await dialogue({
        titre: 'Le modèle Word contient des erreurs',
        contenu: [
          h('p', {}, 'Corrigez le modèle dans Word, puis rechargez-le dans les paramètres :'),
          h(
            'ul',
            {},
            e.erreurs.map((m) => h('li', {}, m)),
          ),
        ],
        boutons: [
          { texte: 'Fermer', valeur: false },
          { texte: 'Ouvrir les paramètres', valeur: true, variante: 'primaire' },
        ],
      });
      if (ok) aller('/parametres');
    } else {
      await afficherErreur(e, 'Rapport non généré');
    }
    return;
  }
  att.fermer();

  const nom = nomFichierRapport(projet);
  const peutPartager = partageDisponible(blob, nom);
  const choix = await dialogue({
    titre: 'Rapport prêt',
    contenu: [
      h('p', {}, h('strong', {}, nom)),
      h('p', {}, `Taille : ${taille(blob.size)}. Ouvrez-le dans Word pour le finaliser.`),
    ],
    boutons: [
      { texte: 'Fermer', valeur: null },
      peutPartager ? { texte: 'Partager…', valeur: 'partager' } : null,
      { texte: 'Télécharger', valeur: 'telecharger', variante: 'primaire' },
    ].filter(Boolean),
  });
  if (!choix) return;
  try {
    if (choix === 'partager') {
      if (!(await partager(blob, nom))) return;
    } else {
      telecharger(blob, nom);
    }
    await st.markExported(projectId, 'rapport');
    toast('Rapport Word enregistré');
  } catch (e) {
    await informer('Rapport non enregistré', e.message);
  }
}

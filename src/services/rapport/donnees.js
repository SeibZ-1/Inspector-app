// Préparation des données du rapport Word (aucune mise en page ici : elle est dans le modèle).
//
// Ce module transforme le projet et ses constats en un objet dont les clés sont
// exactement les balises du modèle (voir balises.js). Il ne dépend ni de Word
// ni de la base de données : on peut modifier le modèle dans Word sans toucher au code.
import { CRITICITES, statut as trouverStatut } from '../../domain/constants.js';
import { dateCourte, dateHeure } from '../../domain/format.js';
import { trierConstats } from '../../domain/sort.js';

/** Dimensions maximales dans le document (px), proportions conservées. */
export const TAILLE_PHOTO = { largeur: 300, hauteur: 300 };
export const TAILLE_PLAN = { largeur: 600, hauteur: 800 };

export const NON_LOCALISE = 'Non localisé sur un plan';
export const SANS_CATEGORIE = 'Sans catégorie';

/** Taille d'affichage qui tient dans la boîte, proportions conservées. */
export function ajuster(largeur, hauteur, max) {
  if (!largeur || !hauteur) return { width: max.largeur, height: max.hauteur };
  const r = Math.min(max.largeur / largeur, max.hauteur / hauteur);
  return { width: Math.round(largeur * r), height: Math.round(hauteur * r) };
}

/**
 * Image au format attendu par easy-template-x.
 * L'image source garde sa définition (ex. 1600 px) : seule sa taille d'affichage est réduite,
 * pour rester nette à l'impression.
 */
export function image({ donnees, type, largeur, hauteur }, max, texteAlternatif) {
  return {
    _type: 'image',
    source: donnees,
    format: type === 'image/png' ? 'image/png' : 'image/jpeg',
    altText: texteAlternatif,
    ...ajuster(largeur, hauteur, max),
  };
}

/**
 * @param {object} p
 * @param {object} p.projet
 * @param {Array}  p.constats         constats validés du projet
 * @param {'numero'|'categorie'|'criticite'} p.tri
 * @param {Map<string, {donnees: ArrayBuffer, type: string, largeur: number, hauteur: number}>} p.photos  par id de photo
 * @param {Array<{id, nom, image}>} [p.plans]  plans aplatis avec leurs pastilles (étape 4)
 * @param {Date} [p.maintenant]
 * @returns {object} données pour le modèle
 */
export function preparerDonneesRapport({
  projet,
  constats,
  tri = 'numero',
  photos = new Map(),
  plans = [],
  maintenant = new Date(),
}) {
  const nomCategorie = (id) => projet.categories.find((c) => c.id === id)?.nom ?? SANS_CATEGORIE;
  const nomPlan = (id) => plans.find((p) => p.id === id)?.nom;
  const compter = (crit) => constats.filter((c) => c.criticite === crit).length;

  const lignesConstats = trierConstats(constats, tri, projet.categories).map((c) => {
    const sousLoc = (c.sousLocalisation ?? '').trim();
    const ph = (c.photoIds ?? []).filter((id) => photos.has(id));
    const lignesPhotos = [];
    for (let i = 0; i < ph.length; i += 2) {
      const legende = (k) => `Photo ${c.numero}.${k + 1}`;
      const droite = ph[i + 1];
      lignesPhotos.push({
        photoGauche: image(photos.get(ph[i]), TAILLE_PHOTO, legende(i)),
        legendeGauche: legende(i),
        photoDroite: droite ? image(photos.get(droite), TAILLE_PHOTO, legende(i + 1)) : null,
        legendeDroite: droite ? legende(i + 1) : '',
      });
    }
    const crit = c.criticite;
    return {
      numero: c.numero,
      sousLocalisation: sousLoc,
      aSousLocalisation: sousLoc.length > 0,
      categorie: nomCategorie(c.categorieId),
      estCritique: crit === 'critique',
      estEleve: crit === 'eleve',
      estMoyen: crit === 'moyen',
      estFaible: crit === 'faible',
      statut: trouverStatut(c.statut)?.label ?? '',
      dateConstat: dateHeure(c.creeLe),
      planConstat: (c.position && nomPlan(c.position.planId)) || NON_LOCALISE,
      descriptionConstat: c.description ?? '',
      aPhotos: lignesPhotos.length > 0,
      lignesPhotos,
    };
  });

  const [nbCritique, nbEleve, nbMoyen, nbFaible] = CRITICITES.map((k) => compter(k.id));
  return {
    nomProjet: projet.nom,
    localisation: projet.localisation ?? '',
    dateVisite: dateCourte(projet.dateVisite),
    auteur: projet.auteur ?? '',
    participants: projet.participants ?? '',
    description: projet.description ?? '',
    dateRapport: dateHeure(maintenant.toISOString()),

    nbConstats: constats.length,
    nbCritique,
    nbEleve,
    nbMoyen,
    nbFaible,

    aConstats: constats.length > 0,
    aucunConstat: constats.length === 0,
    aPlans: plans.length > 0,

    plans: plans.map((p) => ({ nomPlan: p.nom, imagePlan: image(p.image, TAILLE_PLAN, p.nom) })),
    constats: lignesConstats,
  };
}

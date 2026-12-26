// Modèle Word utilisé pour le rapport : celui fourni avec l'application, ou un modèle personnalisé
// chargé depuis les paramètres généraux (enregistré sur l'appareil).
import { storageService as st } from '../../storage/storageService.js';

const CLE = 'modeleRapport';
/** Fichier intégré à l'application (disponible hors ligne). */
export const URL_MODELE_DEFAUT = import.meta.env.BASE_URL + 'modele-rapport-de-visite.docx';
export const NOM_MODELE_DEFAUT = 'Modèle de rapport de visite (fourni avec l’application)';

/** @returns {Promise<{nom: string, personnalise: boolean, chargeLe?: string, donnees: ArrayBuffer}>} */
export async function chargerModele() {
  const perso = await st.getSetting(CLE);
  if (perso?.blob) {
    return { nom: perso.nom, personnalise: true, chargeLe: perso.chargeLe, donnees: await perso.blob.arrayBuffer() };
  }
  let r;
  try {
    r = await fetch(URL_MODELE_DEFAUT);
  } catch {
    r = null;
  }
  if (!r?.ok) {
    throw new Error(
      'Le modèle Word intégré est introuvable. Ouvrez l’application une fois avec une connexion Internet, puis réessayez.',
    );
  }
  return { nom: NOM_MODELE_DEFAUT, personnalise: false, donnees: await r.arrayBuffer() };
}

/** Informations sur le modèle actuel, sans le charger. */
export async function infoModele() {
  const perso = await st.getSetting(CLE);
  return perso?.blob
    ? { nom: perso.nom, personnalise: true, chargeLe: perso.chargeLe, taille: perso.blob.size }
    : { nom: NOM_MODELE_DEFAUT, personnalise: false };
}

/** Enregistre un modèle personnalisé (déjà vérifié). */
export function enregistrerModelePerso(fichier) {
  return st.setSetting(CLE, {
    nom: fichier.name,
    blob: new Blob([fichier], {
      type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    }),
    chargeLe: new Date().toISOString(),
  });
}

/** Revient au modèle fourni avec l'application. */
export function retablirModeleDefaut() {
  return st.setSetting(CLE, null);
}

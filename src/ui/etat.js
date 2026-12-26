// État partagé de l'interface (sans données de visite : celles-ci restent dans storageService).

/* Saisie d'un constat en cours : aucune mise à jour ne doit s'installer pendant ce temps. */
let saisieEnCours = false;
const abonnes = new Set();

export function setSaisieEnCours(v) {
  saisieEnCours = v;
  for (const fn of abonnes) fn(v);
}
export function estSaisieEnCours() {
  return saisieEnCours;
}
export function onSaisieChange(fn) {
  abonnes.add(fn);
  return () => abonnes.delete(fn);
}

/*
 * Brouillons déjà « repris » pendant cette session de la page.
 * Après un rechargement (ou si Android a fermé la page), l'ensemble est vide :
 * l'application propose alors « Reprendre le brouillon » ou « Abandonner ».
 */
const brouillonsRepris = new Set();
export const brouillonsDeSession = {
  ajouter: (id) => brouillonsRepris.add(id),
  contient: (id) => brouillonsRepris.has(id),
  retirer: (id) => brouillonsRepris.delete(id),
};

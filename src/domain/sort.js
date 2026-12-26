// Tri des constats : par numéro, par catégorie ou par criticité.
import { CRITICITES } from './constants.js';

const rangCriticite = (id) => {
  const i = CRITICITES.findIndex((c) => c.id === id);
  return i === -1 ? CRITICITES.length : i;
};

/**
 * @param {Array} constats
 * @param {'numero'|'categorie'|'criticite'} mode
 * @param {Array<{id:string, nom:string}>} categories  catégories du projet
 * @returns {Array} nouvelle liste triée (l'originale n'est pas modifiée)
 */
export function trierConstats(constats, mode, categories = []) {
  const nomCat = (id) => categories.find((c) => c.id === id)?.nom ?? '\uffff'; // sans catégorie en dernier
  const parNumero = (a, b) => a.numero - b.numero;
  const liste = [...constats];
  if (mode === 'categorie') {
    liste.sort(
      (a, b) =>
        nomCat(a.categorieId).localeCompare(nomCat(b.categorieId), 'fr', { sensitivity: 'base' }) || parNumero(a, b),
    );
  } else if (mode === 'criticite') {
    liste.sort((a, b) => rangCriticite(a.criticite) - rangCriticite(b.criticite) || parNumero(a, b));
  } else {
    liste.sort(parNumero);
  }
  return liste;
}

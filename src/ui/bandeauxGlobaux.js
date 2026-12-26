// Bandeaux affichés en haut de tous les écrans (mise à jour, stockage, etc.).
import { h } from './dom.js';

const bandeaux = new Map();

function zone() {
  return document.getElementById('bandeaux-globaux');
}

function rendre() {
  const z = zone();
  if (!z) return;
  z.replaceChildren(...bandeaux.values());
}

/**
 * Affiche (ou remplace) le bandeau `id`. Passer contenu=null pour le retirer.
 * type : 'info' | 'alerte' | 'danger'
 */
export function definirBandeau(id, type, ...contenu) {
  if (contenu.length === 0 || contenu[0] == null) bandeaux.delete(id);
  else bandeaux.set(id, h('div', { class: `bandeau bandeau-${type}`, role: 'alert' }, contenu));
  rendre();
}

export function retirerBandeau(id) {
  bandeaux.delete(id);
  rendre();
}

// Mise en page commune : barre de titre, contenu, barre d'actions fixe en bas.
import { h, icone } from './dom.js';
import { aller } from '../router.js';

/**
 * @param {HTMLElement} conteneur
 * @param {object} o
 * @param {string} o.titre
 * @param {string} [o.sousTitre]
 * @param {string|Function} [o.retour]  chemin de retour, ou fonction appelée au clic
 * @param {Node[]} [o.actions]  boutons à droite de la barre de titre
 * @param {Node[]} [o.barreBas] boutons de la barre fixe du bas
 * @returns {HTMLElement} zone de contenu à remplir
 */
export function page(conteneur, { titre, sousTitre, retour, actions = [], barreBas = null }) {
  const contenu = h('main', { class: 'contenu', id: 'contenu' });
  const entete = h(
    'header',
    { class: 'entete' },
    retour
      ? h(
          'button',
          {
            type: 'button',
            class: 'btn-icone',
            'aria-label': 'Retour',
            title: 'Retour',
            onclick: () => (typeof retour === 'function' ? retour() : aller(retour)),
          },
          icone('retour'),
        )
      : null,
    h(
      'div',
      { class: 'entete-titres' },
      h('h1', {}, titre),
      sousTitre ? h('p', { class: 'sous-titre' }, sousTitre) : null,
    ),
    h('div', { class: 'entete-actions' }, actions),
  );
  conteneur.append(entete, contenu);
  if (barreBas) {
    conteneur.append(h('div', { class: 'barre-bas' }, h('div', { class: 'barre-bas-inner' }, barreBas)));
    conteneur.classList.add('avec-barre-bas');
  } else {
    conteneur.classList.remove('avec-barre-bas');
  }
  document.title = titre ? `${titre} – Constats de visite` : 'Constats de visite';
  return contenu;
}

/** Bandeau d'avertissement intégré à une page. type : 'info' | 'alerte' | 'danger' */
export function bandeau(type, ...enfants) {
  return h('div', { class: `bandeau bandeau-${type}`, role: type === 'info' ? 'status' : 'alert' }, enfants);
}

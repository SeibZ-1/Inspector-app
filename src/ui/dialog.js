// Boîtes de dialogue (confirmation, choix, message) basées sur <dialog>.
import { h } from './dom.js';

/**
 * Ouvre une boîte de dialogue et renvoie (Promise) la valeur du bouton choisi,
 * ou null si elle est fermée (touche Échap, bouton Retour d'Android…).
 * @param {object} o
 * @param {string} o.titre
 * @param {string|Node|Array} o.contenu
 * @param {Array<{texte, valeur, variante?, avant?}>} o.boutons  dans l'ordre d'affichage ;
 *   `avant()` peut renvoyer false pour garder la boîte ouverte (ex. : case non cochée).
 */
export function dialogue({ titre, contenu, boutons, classe = '' }) {
  return new Promise((resolve) => {
    const dlg = h(
      'dialog',
      { class: `dialogue ${classe}`.trim(), 'aria-labelledby': 'dlg-titre' },
      h('h2', { id: 'dlg-titre' }, titre),
      h('div', { class: 'dialogue-contenu' }, contenu),
      h(
        'div',
        { class: 'dialogue-boutons' },
        boutons.map((b) =>
          h(
            'button',
            {
              type: 'button',
              class: `btn btn-${b.variante || 'secondaire'}`,
              onclick: () => {
                if (b.avant && b.avant() === false) return;
                fermer(typeof b.valeur === 'function' ? b.valeur() : b.valeur);
              },
            },
            b.texte,
          ),
        ),
      ),
    );
    let fini = false;
    function fermer(v) {
      if (fini) return;
      fini = true;
      dlg.close();
      dlg.remove();
      resolve(v);
    }
    dlg.addEventListener('cancel', (e) => {
      e.preventDefault();
      fermer(null);
    });
    document.body.append(dlg);
    dlg.showModal();
    // Le focus va sur le dernier bouton non dangereux (action la plus sûre)
    const sur = [...dlg.querySelectorAll('.dialogue-boutons button')].find((b) => !b.classList.contains('btn-danger'));
    sur?.focus();
  });
}

/** Confirmation simple : renvoie true ou false. */
export async function confirmer(titre, contenu, { oui = 'Confirmer', non = 'Annuler', danger = false } = {}) {
  const r = await dialogue({
    titre,
    contenu,
    boutons: [
      { texte: non, valeur: false },
      { texte: oui, valeur: true, variante: danger ? 'danger' : 'primaire' },
    ],
  });
  return r === true;
}

/** Message d'information ou d'erreur. */
export function informer(titre, contenu) {
  return dialogue({ titre, contenu, boutons: [{ texte: 'OK', valeur: true, variante: 'primaire' }] });
}

/** Affiche une erreur de façon compréhensible. */
export function afficherErreur(e, titre = 'Une erreur est survenue') {
  console.error(e);
  const message = e?.message || String(e);
  return informer(titre, message);
}

/** Petit message temporaire en bas de l'écran. */
export function toast(message, duree = 3000) {
  let zone = document.getElementById('toasts');
  if (!zone) {
    zone = h('div', { id: 'toasts', role: 'status', 'aria-live': 'polite' });
    document.body.append(zone);
  }
  const t = h('div', { class: 'toast' }, message);
  zone.replaceChildren(t); // un seul message à la fois
  setTimeout(() => t.remove(), duree);
}

/**
 * Fenêtre d'attente (non fermable) pendant un traitement long.
 * @returns {{ message(texte: string): void, fermer(): void }}
 */
export function attente(texte) {
  const p = h('p', { role: 'status', 'aria-live': 'polite' }, texte);
  const dlg = h(
    'dialog',
    { class: 'dialogue dialogue-attente' },
    h('div', { class: 'roue', 'aria-hidden': 'true' }),
    p,
  );
  dlg.addEventListener('cancel', (e) => e.preventDefault());
  document.body.append(dlg);
  dlg.showModal();
  return {
    message: (t) => (p.textContent = t),
    fermer: () => {
      dlg.close();
      dlg.remove();
    },
  };
}

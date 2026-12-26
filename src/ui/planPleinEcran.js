// Plan affiché en plein écran, pour placer la pastille d'un constat ou consulter un plan.
import { h, bouton } from './dom.js';
import { creerVisionneuse } from './visionneusePlan.js';
import { criticite } from '../domain/constants.js';

const GRIS = { couleur: '#616161', texte: '#FFFFFF' };

/** Couleurs de la pastille selon la criticité (gris si non choisie). */
export function couleursPastille(idCriticite) {
  const c = criticite(idCriticite);
  return c ? { couleur: c.couleur, texte: c.texte } : GRIS;
}

/** Pastilles des constats d'un plan, les plus critiques dessinées en dernier (au-dessus). */
export function pastillesDuPlan(constats, planId, { sauf } = {}) {
  const rang = { critique: 4, eleve: 3, moyen: 2, faible: 1 };
  return constats
    .filter((c) => c.position?.planId === planId && c.id !== sauf)
    .sort((a, b) => (rang[a.criticite] ?? 0) - (rang[b.criticite] ?? 0) || b.numero - a.numero)
    .map((c) => ({ id: c.id, numero: c.numero, x: c.position.x, y: c.position.y, ...couleursPastille(c.criticite) }));
}

/**
 * @param {object} o
 * @param {{nom, largeur, hauteur}} o.plan
 * @param {Blob} o.blob                     image d'origine du plan
 * @param {Array} o.pastilles               pastilles des autres constats
 * @param {{numero, criticite, x?, y?}} [o.active]  constat à placer (mode placement)
 * @returns {Promise<{x, y}|{ouvrir: string}|null>}
 *   placement : la position validée, ou null si annulé ;
 *   consultation : {ouvrir: idConstat} si une pastille est touchée, sinon null.
 */
export function ouvrirPlan({ plan, blob, pastilles, active = null }) {
  const placement = !!active;
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    let position = active && active.x != null ? { x: active.x, y: active.y } : null;
    let fini = false;

    const btnValider = placement
      ? bouton('Valider la position', () => fermer(position), { variante: 'primaire', disabled: !position })
      : null;
    const consigne = h(
      'p',
      { class: 'pe-consigne', role: 'status' },
      placement
        ? position
          ? 'Touchez ailleurs ou faites glisser la pastille pour la déplacer.'
          : 'Touchez le plan à l’endroit du constat.'
        : 'Touchez une pastille pour ouvrir le constat.',
    );

    const vis = creerVisionneuse({
      url,
      largeur: plan.largeur,
      hauteur: plan.hauteur,
      pastilles: placement ? pastilles.map((p) => ({ ...p, attenuee: true })) : pastilles,
      active: placement ? { numero: active.numero, ...couleursPastille(active.criticite), ...position } : null,
      modifiable: placement,
      onPoser: (p) => {
        position = p;
        btnValider.disabled = false;
        consigne.textContent = 'Position choisie. Validez, ou touchez ailleurs pour la corriger.';
      },
      onOuvrir: (id) => fermer({ ouvrir: id }),
      onErreurImage: () => {
        consigne.textContent = 'Cet appareil ne parvient pas à afficher ce plan (image trop grande pour sa mémoire).';
      },
    });

    const dlg = h(
      'dialog',
      { class: 'plein-ecran', 'aria-label': `Plan ${plan.nom}` },
      h(
        'header',
        { class: 'pe-entete' },
        h(
          'div',
          { class: 'pe-titre' },
          h('h2', {}, placement ? `Placer le constat n° ${active.numero}` : plan.nom),
          placement ? h('p', {}, plan.nom) : null,
        ),
        bouton(placement ? 'Annuler' : 'Fermer', () => fermer(null)),
      ),
      consigne,
      vis.element,
      placement ? h('footer', { class: 'pe-pied' }, btnValider) : null,
    );

    function fermer(v) {
      if (fini) return;
      fini = true;
      vis.detruire();
      dlg.close();
      dlg.remove();
      URL.revokeObjectURL(url);
      resolve(v);
    }
    dlg.addEventListener('cancel', (e) => {
      e.preventDefault();
      fermer(null);
    });
    document.body.append(dlg);
    dlg.showModal();
    requestAnimationFrame(() => vis.ajuster());
  });
}

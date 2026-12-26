// Petits outils pour construire l'interface sans framework.

/**
 * Crée un élément HTML.
 *   h('button', { class: 'btn', onclick: fn, disabled: true }, 'Texte')
 * - les propriétés "on..." deviennent des écouteurs d'événements ;
 * - class, for, aria-*, data-*, role… deviennent des attributs ;
 * - les enfants null/false sont ignorés, les tableaux sont aplatis.
 */
export function h(tag, props = {}, ...enfants) {
  const el = document.createElement(tag);
  for (const [cle, val] of Object.entries(props || {})) {
    if (val == null || val === false) continue;
    if (cle.startsWith('on') && typeof val === 'function') {
      el.addEventListener(cle.slice(2), val);
    } else if (cle === 'style' && typeof val === 'object') {
      for (const [p, v] of Object.entries(val)) {
        if (p.startsWith('--')) el.style.setProperty(p, v);
        else el.style[p] = v;
      }
    } else if (cle === 'html') {
      el.innerHTML = val; // réservé aux icônes SVG internes, jamais à du texte saisi
    } else if (cle in el && !cle.includes('-') && cle !== 'list' && cle !== 'form') {
      el[cle] = val;
    } else {
      el.setAttribute(cle === 'className' ? 'class' : cle, val === true ? '' : val);
    }
  }
  ajouter(el, enfants);
  return el;
}

function ajouter(el, enfants) {
  for (const e of enfants.flat(Infinity)) {
    if (e == null || e === false) continue;
    el.append(e instanceof Node ? e : document.createTextNode(String(e)));
  }
}

/** Icônes SVG intégrées (aucun chargement externe). */
const ICONES = {
  retour: '<path d="M15 5l-7 7 7 7" />',
  plus: '<path d="M12 5v14M5 12h14" />',
  crayon: '<path d="M4 20h4L19 9l-4-4L4 16v4z" /><path d="M14 6l4 4" />',
  poubelle: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" />',
  document: '<path d="M6 3h8l4 4v14H6z" /><path d="M14 3v4h4M9 12h6M9 16h6" />',
  alerte: '<path d="M12 3l10 18H2z" /><path d="M12 10v5M12 18v.5" />',
  brouillon: '<path d="M4 20h4L19 9l-4-4L4 16v4z" />',
  telecharger: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14" />',
  envoyer: '<path d="M12 20V9M7 14l5-5 5 5M5 4h14" />',
  reglages:
    '<circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1" />',
  cadre: '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" />',
  plan: '<path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z" /><path d="M9 4v14M15 6v14" />',
  epingle: '<path d="M12 21s-6-5.5-6-11a6 6 0 0 1 12 0c0 5.5-6 11-6 11z" /><circle cx="12" cy="10" r="2.2" />',
  haut: '<path d="M6 15l6-6 6 6" />',
  bas: '<path d="M6 9l6 6 6-6" />',
  masque:
    '<rect x="3" y="5" width="18" height="14" rx="2" /><rect x="7" y="8" width="7" height="6" fill="currentColor" />',
  pinceau: '<path d="M4 20c3 0 5-1.5 5-4l9-9-3-3-9 9c-2.5 0-4 2-2 7z" />',
  appareil: '<path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" />',
  galerie:
    '<rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 16l5-5 4 4 3-3 6 6" /><circle cx="16" cy="9" r="1.5" />',
  partager:
    '<circle cx="18" cy="5" r="2.5" /><circle cx="6" cy="12" r="2.5" /><circle cx="18" cy="19" r="2.5" /><path d="M8.2 10.8l7.6-4.4M8.2 13.2l7.6 4.4" />',
};

export function icone(nom, titre = '') {
  const span = document.createElement('span');
  span.className = 'icone';
  span.setAttribute('aria-hidden', titre ? 'false' : 'true');
  span.innerHTML = `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${titre ? `<title>${titre}</title>` : ''}${ICONES[nom] || ''}</svg>`;
  return span;
}

/** Bouton standard. variante : 'primaire' | 'secondaire' | 'danger' | 'discret' */
export function bouton(texte, onclick, { variante = 'secondaire', icone: ic = null, ...autres } = {}) {
  return h(
    'button',
    { type: 'button', class: `btn btn-${variante}`, onclick, ...autres },
    ic ? icone(ic) : null,
    texte,
  );
}

/** Champ de formulaire avec libellé. */
export function champ(libelle, controle, aide = null) {
  const id = controle.id || 'c-' + Math.random().toString(36).slice(2, 9);
  controle.id = id;
  return h(
    'div',
    { class: 'champ' },
    h('label', { for: id }, libelle),
    controle,
    aide ? h('p', { class: 'aide' }, aide) : null,
  );
}

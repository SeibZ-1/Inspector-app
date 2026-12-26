// Visionneuse de plan : zoom et déplacement au doigt (ou à la souris), pastilles numérotées.
//
// Règles anti-erreur : une pastille n'est posée que par un TOUCHER BREF ET IMMOBILE
// avec un seul doigt. Un glissé (déplacement), un pincement (zoom) ou un appui
// long ne posent jamais de pastille.
import { h, icone } from './dom.js';

const SEUIL_MOUVEMENT = 10; // px : au-delà, le geste est un déplacement
const DUREE_MAX_TOUCHER = 600; // ms : au-delà, ce n'est plus un toucher bref

/**
 * @param {object} o
 * @param {string} o.url          adresse de l'image du plan
 * @param {number} o.largeur      dimensions d'origine du plan (px)
 * @param {number} o.hauteur
 * @param {Array<{id, numero, x, y, couleur, texte, attenuee?}>} [o.pastilles]  pastilles affichées
 * @param {{x, y, numero, couleur, texte}|null} [o.active]  pastille modifiable (mode édition)
 * @param {boolean} [o.modifiable] vrai : un toucher pose/déplace la pastille active
 * @param {(pos: {x, y}) => void} [o.onPoser]
 * @param {(id: string) => void} [o.onOuvrir]  toucher d'une pastille (mode consultation)
 * @param {() => void} [o.onErreurImage]
 */
export function creerVisionneuse({
  url,
  largeur,
  hauteur,
  pastilles = [],
  active = null,
  modifiable = false,
  onPoser = () => {},
  onOuvrir = () => {},
  onErreurImage = () => {},
}) {
  let s = 1; // échelle
  let tx = 0; // translation (px écran)
  let ty = 0;
  let sMin = 0.05;
  let sMax = 4;
  let pos = active && active.x != null ? { x: active.x, y: active.y } : null;

  const img = h('img', { src: url, alt: 'Plan', draggable: false, class: 'vp-image' });
  img.addEventListener('error', () => onErreurImage());
  const calque = h('div', { class: 'vp-calque' });
  const contenu = h(
    'div',
    { class: 'vp-contenu', style: { width: largeur + 'px', height: hauteur + 'px' } },
    img,
    calque,
  );
  const vue = h(
    'div',
    { class: 'vp-vue', tabindex: '0', 'aria-label': 'Plan : glissez pour vous déplacer, pincez pour zoomer' },
    contenu,
  );

  const zoomer = (facteur, cx, cy) => {
    const r = vue.getBoundingClientRect();
    cx ??= r.width / 2;
    cy ??= r.height / 2;
    const ns = Math.min(sMax, Math.max(sMin, s * facteur));
    tx = cx - ((cx - tx) / s) * ns;
    ty = cy - ((cy - ty) / s) * ns;
    s = ns;
    appliquer();
  };
  const commandes = h(
    'div',
    { class: 'vp-commandes' },
    h('button', { type: 'button', class: 'vp-btn', 'aria-label': 'Zoomer', onclick: () => zoomer(1.6) }, '+'),
    h('button', { type: 'button', class: 'vp-btn', 'aria-label': 'Dézoomer', onclick: () => zoomer(1 / 1.6) }, '−'),
    h(
      'button',
      { type: 'button', class: 'vp-btn', 'aria-label': 'Voir tout le plan', onclick: () => ajuster() },
      icone('cadre'),
    ),
  );
  const element = h('div', { class: 'vp' }, vue, commandes);

  /* ---------- rendu ---------- */
  function creerPastille(p, classe) {
    const b = h(
      'button',
      {
        type: 'button',
        class: `vp-pastille ${classe}`,
        'data-id': p.id ?? '',
        'aria-label': `Constat n° ${p.numero}`,
        style: { left: p.x * 100 + '%', top: p.y * 100 + '%', background: p.couleur, color: p.texte },
        tabindex: modifiable ? '-1' : '0',
        // Activation au clavier seulement (detail = 0) : les touchers sont gérés par la vue
        onclick: (e) => {
          if (e.detail === 0 && !modifiable && p.id) onOuvrir(p.id);
        },
      },
      String(p.numero),
    );
    return b;
  }

  function rendrePastilles() {
    const el = pastilles.map((p) => creerPastille(p, p.attenuee ? 'vp-attenuee' : ''));
    if (pos && active) el.push(creerPastille({ ...active, ...pos, id: '' }, 'vp-active'));
    calque.replaceChildren(...el);
    appliquer();
  }

  function limiter() {
    const r = vue.getBoundingClientRect();
    const l = largeur * s;
    const hh = hauteur * s;
    const marge = 60;
    const borne = (t, taille, vu) => {
      const min = Math.min(0, vu - taille) - marge;
      const max = Math.max(0, vu - taille) + marge;
      return Math.min(max, Math.max(min, t));
    };
    tx = borne(tx, l, r.width);
    ty = borne(ty, hh, r.height);
  }

  function appliquer() {
    limiter();
    contenu.style.transform = `translate(${tx}px, ${ty}px) scale(${s})`;
    // Les pastilles gardent la même taille à l'écran quel que soit le zoom
    for (const b of calque.children) b.style.transform = `translate(-50%, -50%) scale(${1 / s})`;
  }

  /** Affiche le plan entier, centré. */
  function ajuster() {
    const r = vue.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const ajuste = Math.min(r.width / largeur, r.height / hauteur);
    sMin = ajuste * 0.8;
    sMax = Math.max(ajuste * 12, 2);
    s = ajuste;
    tx = (r.width - largeur * s) / 2;
    ty = (r.height - hauteur * s) / 2;
    appliquer();
  }

  /** Coordonnées relatives (0 à 1) d'un point de l'écran. */
  function versPlan(clientX, clientY) {
    const r = vue.getBoundingClientRect();
    return {
      x: Math.min(1, Math.max(0, (clientX - r.left - tx) / s / largeur)),
      y: Math.min(1, Math.max(0, (clientY - r.top - ty) / s / hauteur)),
    };
  }

  /* ---------- gestes ---------- */
  const doigts = new Map();
  let geste = null;

  vue.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    vue.setPointerCapture(e.pointerId);
    doigts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (doigts.size === 1) {
      const cible = e.target.closest?.('.vp-pastille');
      geste = {
        debut: { x: e.clientX, y: e.clientY },
        t0: performance.now(),
        tx0: tx,
        ty0: ty,
        multi: false,
        bouge: false,
        cible,
        glissePastille: modifiable && cible?.classList.contains('vp-active'),
        posAvant: pos,
      };
    } else if (geste) {
      // Deuxième doigt : c'est un zoom, jamais une pose de pastille
      if (geste.glissePastille) {
        pos = geste.posAvant;
        geste.glissePastille = false;
        rendrePastilles();
      }
      geste.multi = true;
      const [a, b] = [...doigts.values()];
      const r = vue.getBoundingClientRect();
      geste.pinch = {
        d0: Math.hypot(a.x - b.x, a.y - b.y) || 1,
        m0: { x: (a.x + b.x) / 2 - r.left, y: (a.y + b.y) / 2 - r.top },
        s0: s,
        tx0: tx,
        ty0: ty,
      };
    }
  });

  vue.addEventListener('pointermove', (e) => {
    if (!doigts.has(e.pointerId) || !geste) return;
    doigts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (doigts.size >= 2 && geste.pinch) {
      const [a, b] = [...doigts.values()];
      const r = vue.getBoundingClientRect();
      const p = geste.pinch;
      const m = { x: (a.x + b.x) / 2 - r.left, y: (a.y + b.y) / 2 - r.top };
      const ns = Math.min(sMax, Math.max(sMin, (p.s0 * Math.hypot(a.x - b.x, a.y - b.y)) / p.d0));
      // le point du plan situé sous les doigts reste sous les doigts
      tx = m.x - ((p.m0.x - p.tx0) / p.s0) * ns;
      ty = m.y - ((p.m0.y - p.ty0) / p.s0) * ns;
      s = ns;
      appliquer();
      return;
    }
    const dx = e.clientX - geste.debut.x;
    const dy = e.clientY - geste.debut.y;
    if (!geste.bouge && Math.hypot(dx, dy) > SEUIL_MOUVEMENT) geste.bouge = true;
    if (!geste.bouge || geste.multi) return;
    if (geste.glissePastille) {
      pos = versPlan(e.clientX, e.clientY);
      const b = calque.querySelector('.vp-active');
      if (b) {
        b.style.left = pos.x * 100 + '%';
        b.style.top = pos.y * 100 + '%';
      }
    } else {
      tx = geste.tx0 + dx;
      ty = geste.ty0 + dy;
      appliquer();
    }
  });

  const fin = (e) => {
    if (!doigts.has(e.pointerId)) return;
    doigts.delete(e.pointerId);
    if (doigts.size > 0 || !geste) return;
    const g = geste;
    geste = null;
    if (e.type === 'pointercancel') {
      if (g.glissePastille) {
        pos = g.posAvant;
        rendrePastilles();
      }
      return;
    }
    if (g.multi) return; // zoom : rien d'autre
    if (g.glissePastille && g.bouge) {
      onPoser(pos);
      return;
    }
    const bref = performance.now() - g.t0 < DUREE_MAX_TOUCHER;
    if (g.bouge || !bref) return; // déplacement ou appui long : aucune pose
    if (modifiable) {
      if (g.glissePastille) return; // simple toucher sur la pastille active : rien
      pos = versPlan(e.clientX, e.clientY);
      rendrePastilles();
      onPoser(pos);
    } else if (g.cible?.dataset.id) {
      onOuvrir(g.cible.dataset.id);
    }
  };
  vue.addEventListener('pointerup', fin);
  vue.addEventListener('pointercancel', fin);

  vue.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const r = vue.getBoundingClientRect();
      zoomer(e.deltaY < 0 ? 1.15 : 1 / 1.15, e.clientX - r.left, e.clientY - r.top);
    },
    { passive: false },
  );

  const observateur = new ResizeObserver(() => ajuster());
  observateur.observe(vue);
  img.addEventListener('load', () => ajuster());
  rendrePastilles();

  return {
    element,
    ajuster,
    /** Retire la pastille active (mode édition). */
    retirerPastille() {
      pos = null;
      rendrePastilles();
    },
    position: () => pos,
    detruire() {
      observateur.disconnect();
    },
  };
}

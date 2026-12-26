// Éditeur plein écran d'une photo : annotations (ellipse, flèche, trait) ou masquage RGPD.
// Pointer Events : fonctionne au doigt, au stylet et à la souris.
import { h, bouton } from './dom.js';
import { confirmer, dialogue } from './dialog.js';
import { bandeau } from './layout.js';
import {
  COULEURS_ANNOTATION,
  OUTILS_ANNOTATION,
  dessinerAnnotations,
  normaliserAnnotations,
  memesAnnotations,
} from '../domain/annotations.js';

const TAILLE_MIN = 0.015; // en part de l'image : en dessous, le geste est ignoré (toucher accidentel)

/**
 * Socle commun : image ajustée à l'écran, calque de dessin, gestes.
 * @returns {{element, redessiner, detruire}}
 */
function zoneDessin({ url, largeur, hauteur, onDebut, onMouvement, onFin, dessiner }) {
  const img = h('img', { src: url, alt: '', draggable: false, class: 'ed-image' });
  const canvas = h('canvas', { class: 'ed-calque' });
  const cadre = h('div', { class: 'ed-cadre' }, img, canvas);
  const zone = h('div', { class: 'ed-zone' }, cadre);
  let l = 0;
  let hh = 0;

  function ajuster() {
    const r = zone.getBoundingClientRect();
    const echelle = Math.min(r.width / largeur, r.height / hauteur);
    l = Math.max(1, Math.floor(largeur * echelle));
    hh = Math.max(1, Math.floor(hauteur * echelle));
    cadre.style.width = l + 'px';
    cadre.style.height = hh + 'px';
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(l * dpr);
    canvas.height = Math.round(hh * dpr);
    redessiner();
  }
  function redessiner() {
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    dessiner(ctx, canvas.width, canvas.height);
  }
  const rel = (e) => {
    const r = canvas.getBoundingClientRect();
    return {
      x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)),
      y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)),
    };
  };

  // Un seul doigt dessine ; un deuxième doigt annule le geste en cours.
  const doigts = new Set();
  let actif = null;
  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    doigts.add(e.pointerId);
    if (doigts.size > 1) {
      if (actif !== null) onFin(null);
      actif = null;
      return;
    }
    canvas.setPointerCapture(e.pointerId);
    actif = e.pointerId;
    onDebut(rel(e));
    redessiner();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerId !== actif) return;
    onMouvement(rel(e));
    redessiner();
  });
  const fin = (e) => {
    doigts.delete(e.pointerId);
    if (e.pointerId !== actif) return;
    actif = null;
    onFin(e.type === 'pointercancel' ? null : rel(e));
    redessiner();
  };
  canvas.addEventListener('pointerup', fin);
  canvas.addEventListener('pointercancel', fin);

  const obs = new ResizeObserver(ajuster);
  obs.observe(zone);
  img.addEventListener('load', ajuster);

  return { element: zone, redessiner, ajuster, detruire: () => obs.disconnect() };
}

/** Boîte plein écran ; `fermer(valeur)` résout la promesse. */
function pleinEcran(titre, sousTitre, corps, pied, surFermeture) {
  let resoudre;
  const promesse = new Promise((r) => (resoudre = r));
  let fini = false;
  const dlg = h(
    'dialog',
    { class: 'plein-ecran editeur', 'aria-label': titre },
    h(
      'header',
      { class: 'pe-entete' },
      h('div', { class: 'pe-titre' }, h('h2', {}, titre), sousTitre ? h('p', {}, sousTitre) : null),
      bouton('Fermer', () => surFermeture()),
    ),
    corps,
    h('footer', { class: 'pe-pied' }, pied),
  );
  dlg.addEventListener('cancel', (e) => {
    e.preventDefault();
    surFermeture();
  });
  document.body.append(dlg);
  dlg.showModal();
  return {
    promesse,
    fermer(v) {
      if (fini) return;
      fini = true;
      dlg.close();
      dlg.remove();
      resoudre(v);
    },
  };
}

function segment(libelle, actif, onclick, extra = {}) {
  return h('button', { type: 'button', class: 'segment', 'aria-pressed': String(actif), onclick, ...extra }, libelle);
}

/**
 * Éditeur d'annotations.
 * @param {{blob: Blob, largeur, hauteur, annotations: Array, titre: string}} o
 * @returns {Promise<Array|null>} nouveau calque, ou null si fermé sans enregistrer
 */
export function editerAnnotations({ blob, largeur, hauteur, annotations, titre }) {
  const url = URL.createObjectURL(blob);
  const depart = normaliserAnnotations(annotations);
  let calque = structuredClone(depart);
  let outil = 'ellipse';
  let couleur = 'rouge';
  let enCours = null;

  const zone = zoneDessin({
    url,
    largeur,
    hauteur,
    dessiner: (ctx, l, h) => dessinerAnnotations(ctx, enCours ? [...calque, enCours] : calque, l, h),
    onDebut: (p) => {
      enCours =
        outil === 'trait'
          ? { type: 'trait', couleur, points: [[p.x, p.y]] }
          : { type: outil, couleur, x1: p.x, y1: p.y, x2: p.x, y2: p.y };
    },
    onMouvement: (p) => {
      if (!enCours) return;
      if (enCours.type === 'trait') {
        const [dx, dy] = enCours.points.at(-1);
        if (Math.hypot(p.x - dx, p.y - dy) > 0.002) enCours.points.push([p.x, p.y]);
      } else {
        enCours.x2 = p.x;
        enCours.y2 = p.y;
      }
    },
    onFin: (p) => {
      const a = enCours;
      enCours = null;
      if (!a || !p) return;
      const assezGrand =
        a.type === 'trait'
          ? a.points.length >= 2 &&
            a.points.some(([x, y]) => Math.hypot(x - a.points[0][0], y - a.points[0][1]) > TAILLE_MIN)
          : Math.hypot(a.x2 - a.x1, a.y2 - a.y1) > TAILLE_MIN * 1.5;
      if (!assezGrand) return; // simple toucher : rien n'est dessiné
      calque.push(a);
      maj();
    },
  });

  const btnAnnuler = bouton('Annuler', () => {
    calque.pop();
    maj();
  });
  const btnReinit = bouton(
    'Réinitialiser',
    async () => {
      if (
        await confirmer('Réinitialiser ?', 'Toutes les annotations de cette photo seront effacées.', {
          oui: 'Tout effacer',
          danger: true,
        })
      ) {
        calque = [];
        maj();
      }
    },
    { variante: 'discret' },
  );
  const btnEnregistrer = bouton('Enregistrer les annotations', () => ed.fermer(normaliserAnnotations(calque)), {
    variante: 'primaire',
  });

  const outils = OUTILS_ANNOTATION.map((o) =>
    segment(o.label, o.id === outil, () => {
      outil = o.id;
      outils.forEach((b, i) => b.setAttribute('aria-pressed', String(OUTILS_ANNOTATION[i].id === outil)));
    }),
  );
  const couleurs = COULEURS_ANNOTATION.map((c) =>
    h('button', {
      type: 'button',
      class: 'ed-couleur',
      style: { background: c.valeur },
      'aria-label': c.label,
      title: c.label,
      'aria-pressed': String(c.id === couleur),
      onclick: () => {
        couleur = c.id;
        couleurs.forEach((b, i) => b.setAttribute('aria-pressed', String(COULEURS_ANNOTATION[i].id === couleur)));
      },
    }),
  );

  function maj() {
    btnAnnuler.disabled = calque.length === 0;
    btnReinit.disabled = calque.length === 0;
    zone.redessiner();
  }

  const ed = pleinEcran(
    'Annoter',
    titre,
    [
      h(
        'div',
        { class: 'ed-outils' },
        h('div', { class: 'segments', role: 'group', 'aria-label': 'Outil' }, outils),
        h('div', { class: 'ed-couleurs', role: 'group', 'aria-label': 'Couleur' }, couleurs),
        h('div', { class: 'ed-actions' }, btnAnnuler, btnReinit),
      ),
      zone.element,
    ],
    btnEnregistrer,
    async () => {
      if (
        memesAnnotations(calque, depart) ||
        (await confirmer('Fermer sans enregistrer ?', 'Les modifications des annotations seront perdues.', {
          oui: 'Fermer sans enregistrer',
          danger: true,
        }))
      )
        ed.fermer(null);
    },
  );
  maj();
  requestAnimationFrame(() => zone.ajuster());
  return ed.promesse.finally(() => {
    zone.detruire();
    URL.revokeObjectURL(url);
  });
}

/**
 * Outil de masquage : rectangles opaques. Renvoie les zones après DOUBLE confirmation,
 * ou null. L'application de ces zones à l'image stockée est définitive.
 */
export function choisirZonesMasquage({ blob, largeur, hauteur, titre, dejaExportee }) {
  const url = URL.createObjectURL(blob);
  let zones = [];
  let enCours = null;
  const remplir = (ctx, l, h, z) => {
    ctx.fillStyle = '#000';
    ctx.fillRect(
      Math.min(z.x1, z.x2) * l,
      Math.min(z.y1, z.y2) * h,
      Math.abs(z.x2 - z.x1) * l,
      Math.abs(z.y2 - z.y1) * h,
    );
  };
  const zone = zoneDessin({
    url,
    largeur,
    hauteur,
    dessiner: (ctx, l, h) => {
      for (const z of zones) remplir(ctx, l, h, z);
      if (enCours) {
        ctx.globalAlpha = 0.75;
        remplir(ctx, l, h, enCours);
        ctx.globalAlpha = 1;
      }
    },
    onDebut: (p) => (enCours = { x1: p.x, y1: p.y, x2: p.x, y2: p.y }),
    onMouvement: (p) => {
      if (enCours) Object.assign(enCours, { x2: p.x, y2: p.y });
    },
    onFin: (p) => {
      const z = enCours;
      enCours = null;
      if (!z || !p) return;
      if (Math.abs(z.x2 - z.x1) < TAILLE_MIN || Math.abs(z.y2 - z.y1) < TAILLE_MIN) return;
      zones.push(z);
      maj();
    },
  });

  const btnAnnuler = bouton('Annuler', () => {
    zones.pop();
    maj();
  });
  const btnReinit = bouton(
    'Réinitialiser',
    () => {
      zones = [];
      maj();
    },
    { variante: 'discret' },
  );
  const btnAppliquer = bouton('Appliquer le masquage…', appliquer, { variante: 'danger' });

  function maj() {
    btnAnnuler.disabled = btnReinit.disabled = btnAppliquer.disabled = zones.length === 0;
    zone.redessiner();
  }

  async function appliquer() {
    const caseOk = h('input', { type: 'checkbox', id: 'confirm-masque' });
    const erreur = h('p', { class: 'erreur-champ', role: 'alert' });
    const ok = await dialogue({
      titre: 'Masquer définitivement ?',
      contenu: [
        h(
          'p',
          {},
          `${zones.length} zone${zones.length > 1 ? 's' : ''} noire${zones.length > 1 ? 's' : ''} sera${zones.length > 1 ? 'ont' : ''} incrustée${zones.length > 1 ? 's' : ''} dans la photo. La version non masquée sera supprimée de l’application : c’est irréversible.`,
        ),
        bandeau(
          'alerte',
          'La photo d’origine peut encore se trouver dans la galerie de votre téléphone : supprimez-la vous-même si nécessaire.',
        ),
        dejaExportee
          ? bandeau(
              'alerte',
              'Les sauvegardes .zip et copies téléchargées avant ce masquage contiennent encore la version non masquée : supprimez-les ou refaites l’export.',
            )
          : null,
        h('label', { class: 'case', for: 'confirm-masque' }, caseOk, 'J’ai compris que le masquage est définitif.'),
        erreur,
      ],
      boutons: [
        { texte: 'Retour', valeur: false },
        {
          texte: 'Masquer définitivement',
          valeur: true,
          variante: 'danger',
          avant: () => {
            if (caseOk.checked) return true;
            erreur.textContent = 'Cochez la case pour confirmer.';
            return false;
          },
        },
      ],
    });
    if (ok) ed.fermer(zones.map((z) => ({ ...z })));
  }

  const ed = pleinEcran(
    'Masquer une zone',
    titre,
    [
      h(
        'div',
        { class: 'ed-outils' },
        h(
          'p',
          { class: 'ed-consigne' },
          'Faites glisser le doigt pour couvrir un visage ou une plaque d’un rectangle noir.',
        ),
        h('div', { class: 'ed-actions' }, btnAnnuler, btnReinit),
      ),
      zone.element,
    ],
    btnAppliquer,
    async () => {
      if (
        !zones.length ||
        (await confirmer('Fermer sans masquer ?', 'Les zones tracées ne seront pas appliquées.', { oui: 'Fermer' }))
      )
        ed.fermer(null);
    },
  );
  maj();
  requestAnimationFrame(() => zone.ajuster());
  return ed.promesse.finally(() => {
    zone.detruire();
    URL.revokeObjectURL(url);
  });
}

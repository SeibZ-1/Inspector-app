// Annotations des photos : calque vectoriel, coordonnées relatives (0 à 1) à l'image.
//   { type: 'ellipse' | 'fleche', couleur, x1, y1, x2, y2 }   (ellipse : rectangle englobant ; flèche : départ → pointe)
//   { type: 'trait', couleur, points: [[x, y], ...] }          (trait à main levée)

export const COULEURS_ANNOTATION = [
  { id: 'rouge', label: 'Rouge', valeur: '#E53935' },
  { id: 'jaune', label: 'Jaune', valeur: '#FFD600' },
  { id: 'vert', label: 'Vert', valeur: '#43A047' },
  { id: 'bleu', label: 'Bleu', valeur: '#1E88E5' },
];

export const OUTILS_ANNOTATION = [
  { id: 'ellipse', label: 'Ellipse' },
  { id: 'fleche', label: 'Flèche' },
  { id: 'trait', label: 'Trait' },
];

export function couleurAnnotation(id) {
  return (COULEURS_ANNOTATION.find((c) => c.id === id) ?? COULEURS_ANNOTATION[0]).valeur;
}

/** Vérifie et nettoie un calque d'annotations (coordonnées relatives entre 0 et 1). */
export function normaliserAnnotations(liste) {
  if (!Array.isArray(liste)) return [];
  const num = (v) => (Number.isFinite(v) ? Math.min(1, Math.max(0, Math.round(v * 10000) / 10000)) : null);
  const res = [];
  for (const a of liste) {
    if (!a || !COULEURS_ANNOTATION.some((c) => c.id === a.couleur)) continue;
    if (a.type === 'ellipse' || a.type === 'fleche') {
      const c = [a.x1, a.y1, a.x2, a.y2].map(num);
      if (c.some((v) => v === null)) continue;
      res.push({ type: a.type, couleur: a.couleur, x1: c[0], y1: c[1], x2: c[2], y2: c[3] });
    } else if (a.type === 'trait' && Array.isArray(a.points)) {
      const pts = a.points.map((p) => [num(p?.[0]), num(p?.[1])]).filter((p) => p[0] !== null && p[1] !== null);
      if (pts.length >= 2) res.push({ type: 'trait', couleur: a.couleur, points: pts });
    }
  }
  return res;
}

/** Deux calques identiques ? */
export function memesAnnotations(a, b) {
  return JSON.stringify(normaliserAnnotations(a)) === JSON.stringify(normaliserAnnotations(b));
}

/**
 * Dessine le calque sur un contexte 2D de l×h px. L'épaisseur est proportionnelle à
 * l'image : le rendu est identique à l'écran, dans la copie téléchargée et dans le rapport.
 * Un liseré sombre garde le jaune lisible sur fond clair.
 */
export function dessinerAnnotations(ctx, annotations, l, h) {
  const ep = Math.max(2, Math.max(l, h) * 0.008);
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const a of annotations ?? []) {
    const chemin = () => {
      ctx.beginPath();
      if (a.type === 'ellipse') {
        const cx = ((a.x1 + a.x2) / 2) * l;
        const cy = ((a.y1 + a.y2) / 2) * h;
        const rx = Math.max(1, (Math.abs(a.x2 - a.x1) * l) / 2);
        const ry = Math.max(1, (Math.abs(a.y2 - a.y1) * h) / 2);
        ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      } else if (a.type === 'fleche') {
        const x1 = a.x1 * l,
          y1 = a.y1 * h,
          x2 = a.x2 * l,
          y2 = a.y2 * h;
        const ang = Math.atan2(y2 - y1, x2 - x1);
        const pointe = ep * 4.5;
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.moveTo(x2 - pointe * Math.cos(ang - 0.5), y2 - pointe * Math.sin(ang - 0.5));
        ctx.lineTo(x2, y2);
        ctx.lineTo(x2 - pointe * Math.cos(ang + 0.5), y2 - pointe * Math.sin(ang + 0.5));
      } else if (a.type === 'trait') {
        a.points.forEach(([x, y], i) => (i ? ctx.lineTo(x * l, y * h) : ctx.moveTo(x * l, y * h)));
      }
    };
    chemin();
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.55)';
    ctx.lineWidth = ep * 1.8;
    ctx.stroke();
    chemin();
    ctx.strokeStyle = couleurAnnotation(a.couleur);
    ctx.lineWidth = ep;
    ctx.stroke();
  }
  ctx.restore();
}

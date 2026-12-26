// Traitement des images dans le navigateur : orientation, compression, miniatures.
import { dessinerAnnotations } from '../domain/annotations.js';

export const TAILLE_MAX_PHOTO = 1600; // px, grand côté
export const QUALITE_JPEG = 0.8;
const TAILLE_MINIATURE = 320;

export class ImageError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ImageError';
  }
}

/** Décode une image en appliquant l'orientation EXIF (photo prise en portrait, etc.). */
async function decoder(blob, nom = 'cette image') {
  try {
    return await createImageBitmap(blob, { imageOrientation: 'from-image' });
  } catch {
    throw new ImageError(
      `Impossible de lire ${nom} : format non pris en charge (utilisez JPG ou PNG) ou fichier abîmé.`,
    );
  }
}

/** Dessine l'image réduite (sans agrandir) et l'encode en JPEG. Fond blanc pour les PNG transparents. */
function encoder(bitmap, tailleMax, qualite) {
  const r = Math.min(1, tailleMax / Math.max(bitmap.width, bitmap.height));
  const l = Math.max(1, Math.round(bitmap.width * r));
  const h = Math.max(1, Math.round(bitmap.height * r));
  const canvas = document.createElement('canvas');
  canvas.width = l;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, l, h);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, l, h);
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => {
        canvas.width = canvas.height = 0; // libère la mémoire tout de suite
        if (b) resolve({ blob: b, largeur: l, hauteur: h });
        else
          reject(
            new ImageError("Mémoire insuffisante pour traiter l'image. Fermez d'autres applications et réessayez."),
          );
      },
      'image/jpeg',
      qualite,
    );
  });
}

/**
 * Prépare une photo à l'ajout : orientation corrigée, 1600 px max, JPEG ~80 %.
 * Le résultat est « l'originale » de l'application. Les métadonnées (dont la position GPS)
 * ne sont pas conservées.
 * @returns {Promise<{blob, largeur, hauteur, miniature}>}
 */
export async function preparerPhoto(fichier) {
  const bitmap = await decoder(fichier, fichier.name ? `« ${fichier.name} »` : 'la photo');
  try {
    const photo = await encoder(bitmap, TAILLE_MAX_PHOTO, QUALITE_JPEG);
    const mini = await encoder(bitmap, TAILLE_MINIATURE, 0.7);
    return { ...photo, miniature: mini.blob };
  } finally {
    bitmap.close();
  }
}

/** Miniature d'une image déjà stockée (utilisé à l'import). */
export async function creerMiniature(blob) {
  const bitmap = await decoder(blob);
  try {
    return (await encoder(bitmap, TAILLE_MINIATURE, 0.7)).blob;
  } finally {
    bitmap.close();
  }
}

/** Vérifie qu'une image est lisible et renvoie ses dimensions. */
export async function verifierImage(blob) {
  const bitmap = await decoder(blob);
  const d = { largeur: bitmap.width, hauteur: bitmap.height };
  bitmap.close();
  return d;
}

/* ------------------------------------------------------------------ */
/* Plans                                                               */
/* ------------------------------------------------------------------ */

/** Dimensions lues dans l'en-tête du fichier (sans le décoder), pour les messages d'erreur. */
export async function dimensionsEnTete(blob) {
  const o = new Uint8Array(await blob.slice(0, 256 * 1024).arrayBuffer());
  const v = new DataView(o.buffer);
  if (o[0] === 0x89 && o[1] === 0x50 && o.length > 24) return { largeur: v.getUint32(16), hauteur: v.getUint32(20) };
  if (o[0] === 0xff && o[1] === 0xd8) {
    let i = 2;
    while (i + 9 < o.length) {
      if (o[i] !== 0xff) return null;
      const marqueur = o[i + 1];
      const longueur = v.getUint16(i + 2);
      if (marqueur >= 0xc0 && marqueur <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marqueur)) {
        return { hauteur: v.getUint16(i + 5), largeur: v.getUint16(i + 7) };
      }
      i += 2 + longueur;
    }
  }
  return null;
}

/**
 * Prépare un plan : le fichier d'origine est conservé TEL QUEL (aucune réduction).
 * Si l'appareil ne peut pas le décoder (image trop grande pour sa mémoire), une erreur
 * claire est levée au lieu de réduire l'image en silence.
 * @returns {Promise<{blob, type, largeur, hauteur, miniature}>}
 */
export async function preparerPlan(fichier) {
  const type = fichier.type === 'image/png' || /\.png$/i.test(fichier.name || '') ? 'image/png' : fichier.type;
  if (type !== 'image/jpeg' && type !== 'image/png') {
    throw new ImageError('Le plan doit être une image JPG ou PNG.');
  }
  let bitmap;
  try {
    bitmap = await createImageBitmap(fichier, { imageOrientation: 'from-image' });
  } catch {
    const d = await dimensionsEnTete(fichier).catch(() => null);
    throw new ImageError(
      'Cet appareil ne parvient pas à afficher ce plan' +
        (d ? ` (${d.largeur} × ${d.hauteur} px)` : '') +
        ' : image trop grande pour sa mémoire, ou fichier abîmé. ' +
        'L’application ne réduit pas les plans automatiquement : réduisez-le sur un ordinateur (par exemple à 6000 px de large) puis réessayez.',
    );
  }
  try {
    const mini = await encoder(bitmap, 480, 0.75);
    return {
      blob: new Blob([fichier], { type }),
      type,
      largeur: bitmap.width,
      hauteur: bitmap.height,
      miniature: mini.blob,
    };
  } finally {
    bitmap.close();
  }
}

/**
 * Image du plan pour le rapport, avec les pastilles des constats.
 * La taille des pastilles est calculée pour rester lisible une fois le plan
 * affiché à `largeurAffichee` px dans le document (A4).
 * @param {Blob} blob                 plan d'origine
 * @param {Array<{numero, x, y, couleur, texte}>} pastilles  x, y entre 0 et 1
 * @param {object} o
 * @param {number} o.largeurAffichee  largeur d'affichage dans Word (px)
 * @param {number} [o.tailleMax]      définition maximale de l'image produite (grand côté)
 * @param {number} [o.diametre]       diamètre des pastilles à l'affichage (px)
 * @returns {Promise<{blob, largeur, hauteur, type}>}
 */
export async function aplatirPlan(blob, pastilles, { largeurAffichee, tailleMax = 2400, diametre = 22 }) {
  const bitmap = await decoder(blob, 'le plan');
  try {
    const r = Math.min(1, tailleMax / Math.max(bitmap.width, bitmap.height));
    const l = Math.round(bitmap.width * r);
    const h = Math.round(bitmap.height * r);
    const canvas = document.createElement('canvas');
    canvas.width = l;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, l, h);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, 0, 0, l, h);
    dessinerPastilles(ctx, pastilles, l, h, (diametre * l) / largeurAffichee);
    const type = blob.type === 'image/png' ? 'image/png' : 'image/jpeg';
    const sortie = await new Promise((res) => canvas.toBlob(res, type, 0.9));
    canvas.width = canvas.height = 0;
    if (!sortie) throw new ImageError('Mémoire insuffisante pour préparer le plan du rapport.');
    return { blob: sortie, largeur: l, hauteur: h, type };
  } finally {
    bitmap.close();
  }
}

/** Dessine des pastilles numérotées (les plus critiques au-dessus). */
export function dessinerPastilles(ctx, pastilles, l, h, d) {
  const rayon = d / 2;
  for (const p of pastilles) {
    const x = p.x * l;
    const y = p.y * h;
    ctx.beginPath();
    ctx.arc(x, y, rayon, 0, Math.PI * 2);
    ctx.fillStyle = p.couleur;
    ctx.fill();
    ctx.lineWidth = Math.max(1, d * 0.09);
    ctx.strokeStyle = '#FFFFFF';
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, y, rayon + ctx.lineWidth, 0, Math.PI * 2);
    ctx.lineWidth = Math.max(1, d * 0.05);
    ctx.strokeStyle = '#000000';
    ctx.stroke();
    const texte = String(p.numero);
    ctx.fillStyle = p.texte;
    ctx.font = `700 ${Math.round(d * (texte.length > 2 ? 0.42 : 0.55))}px system-ui, Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(texte, x, y + d * 0.03);
  }
}

/* ------------------------------------------------------------------ */
/* Annotations et masquage                                             */
/* ------------------------------------------------------------------ */

function versBlob(canvas, type, qualite) {
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (b) => {
        canvas.width = canvas.height = 0;
        if (b) resolve(b);
        else
          reject(
            new ImageError("Mémoire insuffisante pour traiter l'image. Fermez d'autres applications et réessayez."),
          );
      },
      type,
      qualite,
    ),
  );
}

/**
 * Image aplatie (photo + annotations), pour le rapport et la copie téléchargée.
 * L'originale et le calque vectoriel restent inchangés dans l'application.
 * Sans annotation, l'image d'origine est renvoyée telle quelle.
 */
export async function aplatirPhoto(blob, annotations) {
  if (!annotations?.length) return blob;
  const bitmap = await decoder(blob, 'la photo');
  try {
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0);
    dessinerAnnotations(ctx, annotations, canvas.width, canvas.height);
    return await versBlob(canvas, 'image/jpeg', 0.9);
  } finally {
    bitmap.close();
  }
}

/**
 * Masquage RGPD : aplats noirs opaques DESSINÉS DANS l'image (pixels remplacés).
 * @param {Blob} blob
 * @param {Array<{x1, y1, x2, y2}>} zones  coordonnées relatives
 * @returns {Promise<{blob, miniature}>}
 */
export async function masquerPhoto(blob, zones) {
  const bitmap = await decoder(blob, 'la photo');
  let sortie;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0);
    ctx.fillStyle = '#000000';
    for (const z of zones) {
      const x = Math.floor(Math.min(z.x1, z.x2) * canvas.width);
      const y = Math.floor(Math.min(z.y1, z.y2) * canvas.height);
      // arrondi vers l'extérieur : aucun pixel du bord n'échappe au masque
      const x2 = Math.ceil(Math.max(z.x1, z.x2) * canvas.width);
      const y2 = Math.ceil(Math.max(z.y1, z.y2) * canvas.height);
      ctx.fillRect(x, y, x2 - x, y2 - y);
    }
    sortie = await versBlob(canvas, 'image/jpeg', QUALITE_JPEG + 0.05);
  } finally {
    bitmap.close();
  }
  return { blob: sortie, miniature: await creerMiniature(sortie) };
}

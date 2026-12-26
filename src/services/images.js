// Traitement des images dans le navigateur : orientation, compression, miniatures.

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

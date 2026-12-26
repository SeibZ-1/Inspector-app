// Mise en forme des dates et petits utilitaires sans dépendance.

const deux = (n) => String(n).padStart(2, '0');

/** Date du jour au format AAAA-MM-JJ (valeur d'un champ <input type="date">). */
export function aujourdHuiISO(d = new Date()) {
  return `${d.getFullYear()}-${deux(d.getMonth() + 1)}-${deux(d.getDate())}`;
}

/** "2026-12-26" -> "26/12/2026" */
export function dateCourte(iso) {
  if (!iso) return '';
  const [a, m, j] = iso.slice(0, 10).split('-');
  return `${j}/${m}/${a}`;
}

/** Horodatage ISO complet -> "JJ/MM/AAAA HH:mm" (heure locale). */
export function dateHeure(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return `${deux(d.getDate())}/${deux(d.getMonth() + 1)}/${d.getFullYear()} ${deux(d.getHours())}:${deux(d.getMinutes())}`;
}

/** Vrai si la date ISO est antérieure de plus de `mois` mois à `maintenant`. */
export function plusVieuxQue(iso, mois, maintenant = new Date()) {
  if (!iso) return false;
  const limite = new Date(maintenant);
  limite.setMonth(limite.getMonth() - mois);
  return new Date(iso) < limite;
}

/** Taille lisible en français : 1536 -> "1,5 Ko". */
export function taille(octets) {
  if (octets == null) return '?';
  const unites = ['o', 'Ko', 'Mo', 'Go', 'To'];
  let v = octets;
  let i = 0;
  while (v >= 1024 && i < unites.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v.toLocaleString('fr-BE', { maximumFractionDigits: i === 0 ? 0 : 1 })} ${unites[i]}`;
}

/** Identifiant unique (UUID v4). */
export function nouvelId() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  // Repli pour de très vieux navigateurs
  return 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
}

/**
 * Nom de fichier sans caractères interdits (Windows, Android) :
 * retire \ / : * ? " < > | et les caractères de contrôle, réduit les espaces.
 */
export function nomFichier(texte, longueurMax = 120) {
  const propre = String(texte ?? '')
    .replace(/[\\/:*?"<>|\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/, '');
  return (propre || 'sans nom').slice(0, longueurMax).trim();
}

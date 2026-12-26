// Format de sauvegarde .zip d'un projet : construction et vérification.
//
// Contenu de l'archive :
//   manifest.json   { format, formatVersion, appVersion, exporteLe }
//   projet.json     { projet, constats, plans, photos }   (annotations comprises)
//   media/<id>.jpg|png   photos « originales » de l'application et plans
//
// Ce module ne touche pas à la base : il reçoit les données de storageService
// (export) ou les prépare pour lui (import). Les fonctions qui décodent les images
// sont fournies par l'appelant, ce qui permet de tester ce module hors navigateur.
import JSZip from 'jszip';
import { normaliserAnnotations } from '../domain/annotations.js';
import { CRITICITES, STATUTS } from '../domain/constants.js';
import { nomFichier, aujourdHuiISO, nouvelId } from '../domain/format.js';

export const FORMAT = 'inspector-app/projet';
/** À augmenter si la structure de projet.json change (et ajouter une conversion dans migrerFormat). */
export const FORMAT_VERSION = 1;

/** Erreur de fichier d'import : le message est affichable tel quel. */
export class ImportError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ImportError';
  }
}

const extension = (type) => (type === 'image/png' ? 'png' : 'jpg');
const cheminMedia = (id, type) => `media/${id}.${extension(type)}`;

/** Nom du fichier : « Projet - [nom] - AAAA-MM-JJ.zip » */
export function nomFichierZip(projet, date = new Date()) {
  return `Projet - ${nomFichier(projet.nom)} - ${aujourdHuiISO(date)}.zip`;
}

/**
 * Construit l'archive à partir de storageService.extractProject().
 * @returns {Promise<Blob>}
 */
export async function construireZip(extraction, { appVersion = '?', type = 'blob' } = {}) {
  const { projet, constats, plans, photos, medias } = extraction;
  const zip = new JSZip();
  zip.file(
    'manifest.json',
    JSON.stringify(
      { format: FORMAT, formatVersion: FORMAT_VERSION, appVersion, exporteLe: new Date().toISOString() },
      null,
      2,
    ),
  );
  zip.file('projet.json', JSON.stringify({ projet, constats, plans, photos }, null, 2));
  for (const m of medias) {
    // Les images sont déjà compressées : on les range sans recompression (plus rapide).
    zip.file(cheminMedia(m.id, m.type), await m.blob.arrayBuffer(), { compression: 'STORE' });
  }
  return zip.generateAsync({ type, compression: 'DEFLATE', compressionOptions: { level: 6 } });
}

/* ------------------------------------------------------------------ */
/* Lecture et vérification                                             */
/* ------------------------------------------------------------------ */

/** Conversion des anciens formats vers le format actuel (aucune pour l'instant). */
function migrerFormat(donnees, version) {
  // Exemple futur : if (version < 2) { ...adapter donnees... }
  return donnees;
}

const estTexte = (v) => typeof v === 'string';
const estId = (v) => typeof v === 'string' && v.length > 0 && v.length < 200;

function verifier(condition, message) {
  if (!condition) throw new ImportError('Fichier de sauvegarde invalide : ' + message);
}

/** Vérifie la structure de projet.json et renvoie une copie propre. */
export function verifierStructure(d) {
  verifier(d && typeof d === 'object', 'contenu illisible.');
  const { projet, constats = [], plans = [], photos = [] } = d;
  verifier(projet && typeof projet === 'object', 'projet absent.');
  verifier(estId(projet.id), 'identifiant du projet absent.');
  verifier(estTexte(projet.nom) && projet.nom.trim(), 'nom du projet absent.');
  verifier(Array.isArray(projet.categories), 'liste des catégories absente.');
  const idsCat = new Set();
  for (const c of projet.categories) {
    verifier(estId(c?.id) && estTexte(c.nom), 'catégorie mal formée.');
    verifier(!idsCat.has(c.id), 'deux catégories ont le même identifiant.');
    idsCat.add(c.id);
  }
  verifier(Array.isArray(constats) && Array.isArray(plans) && Array.isArray(photos), 'listes mal formées.');

  const idsPlans = new Set();
  for (const p of plans) {
    verifier(estId(p?.id) && estTexte(p.nom) && estId(p.mediaId), 'plan mal formé.');
    verifier(!idsPlans.has(p.id), 'deux plans ont le même identifiant.');
    idsPlans.add(p.id);
  }

  const idsConstats = new Set();
  const numeros = new Set();
  const criticites = new Set(CRITICITES.map((c) => c.id));
  const statuts = new Set(STATUTS.map((s) => s.id));
  for (const c of constats) {
    verifier(estId(c?.id), 'constat sans identifiant.');
    verifier(!idsConstats.has(c.id), 'deux constats ont le même identifiant.');
    verifier(Number.isInteger(c.numero) && c.numero > 0, `numéro de constat invalide (${c.numero}).`);
    verifier(!numeros.has(c.numero), `le numéro ${c.numero} est utilisé deux fois.`);
    verifier(criticites.has(c.criticite), `criticité inconnue pour le constat ${c.numero}.`);
    verifier(statuts.has(c.statut), `statut inconnu pour le constat ${c.numero}.`);
    verifier(c.categorieId == null || idsCat.has(c.categorieId), `catégorie inconnue pour le constat ${c.numero}.`);
    verifier(!c.position || idsPlans.has(c.position.planId), `plan inconnu pour le constat ${c.numero}.`);
    verifier(Array.isArray(c.photoIds ?? []), `liste de photos invalide pour le constat ${c.numero}.`);
    idsConstats.add(c.id);
    numeros.add(c.numero);
  }

  const photosParId = new Map();
  for (const p of photos) {
    verifier(estId(p?.id) && estId(p.mediaId), 'photo mal formée.');
    verifier(!photosParId.has(p.id), 'deux photos ont le même identifiant.');
    verifier(idsConstats.has(p.ownerId), 'photo liée à un constat inexistant.');
    verifier(p.annotations == null || Array.isArray(p.annotations), 'annotations mal formées.');
    photosParId.set(p.id, p);
  }
  for (const c of constats) {
    for (const id of c.photoIds ?? []) {
      verifier(photosParId.get(id)?.ownerId === c.id, `photo manquante pour le constat ${c.numero}.`);
    }
  }

  return {
    projet: {
      ...projet,
      nom: projet.nom.trim(),
      compteurConstats: Number.isInteger(projet.compteurConstats) ? projet.compteurConstats : 0,
    },
    constats: constats.map((c) => ({
      ...c,
      description: estTexte(c.description) ? c.description : '',
      sousLocalisation: estTexte(c.sousLocalisation) ? c.sousLocalisation : '',
      photoIds: [...(c.photoIds ?? [])],
      position: c.position ?? null,
    })),
    plans,
    photos: photos.map((p) => ({ ...p, annotations: normaliserAnnotations(p.annotations) })),
  };
}

/**
 * Lit et vérifie entièrement une archive, SANS rien enregistrer.
 * @param {Blob|ArrayBuffer|Uint8Array} fichier
 * @param {object} outils
 * @param {(blob: Blob) => Promise<{largeur:number, hauteur:number}>} outils.verifierImage  lève une erreur si illisible
 * @param {(blob: Blob) => Promise<Blob>} outils.creerMiniature
 * @param {(etape: string) => void} [outils.progression]
 * @returns données prêtes pour storageService.importProject()
 */
export async function lireZip(fichier, { verifierImage, creerMiniature, progression = () => {} }) {
  let zip;
  try {
    zip = await JSZip.loadAsync(fichier);
  } catch {
    throw new ImportError('Ce fichier n’est pas une archive .zip valide (fichier abîmé ou incomplet ?).');
  }
  const lireJson = async (nom) => {
    const f = zip.file(nom);
    if (!f) return undefined;
    try {
      return JSON.parse(await f.async('string'));
    } catch {
      throw new ImportError(`Fichier de sauvegarde invalide : ${nom} est illisible.`);
    }
  };

  const manifest = await lireJson('manifest.json');
  if (!manifest || manifest.format !== FORMAT) {
    throw new ImportError('Ce fichier .zip n’est pas une sauvegarde de projet de cette application.');
  }
  const version = manifest.formatVersion;
  if (!Number.isInteger(version) || version < 1) throw new ImportError('Version du format de sauvegarde invalide.');
  if (version > FORMAT_VERSION) {
    throw new ImportError(
      `Cette sauvegarde vient d’une version plus récente de l’application (format ${version}). ` +
        'Mettez l’application à jour, puis réessayez.',
    );
  }

  const brut = await lireJson('projet.json');
  if (brut === undefined) throw new ImportError('Fichier de sauvegarde invalide : projet.json absent.');
  const d = verifierStructure(migrerFormat(brut, version));

  // Images : présence, lisibilité et miniatures
  const medias = [];
  const lireMedia = async (id, roleAttendu) => {
    const f = zip.file(`media/${id}.jpg`) || zip.file(`media/${id}.png`);
    if (!f) throw new ImportError(`Fichier de sauvegarde incomplet : une image est manquante (${roleAttendu}).`);
    const type = f.name.endsWith('.png') ? 'image/png' : 'image/jpeg';
    const brutImage = await f.async('uint8array');
    const blob = new Blob([brutImage], { type });
    try {
      await verifierImage(blob);
    } catch {
      throw new ImportError(`Fichier de sauvegarde invalide : une image est illisible (${roleAttendu}).`);
    }
    return { blob, type };
  };

  const total = d.photos.length + d.plans.length;
  let n = 0;
  for (const pl of d.plans) {
    progression(`Vérification des images (${++n}/${total})…`);
    const { blob, type } = await lireMedia(pl.mediaId, `plan « ${pl.nom} »`);
    medias.push({ id: pl.mediaId, role: 'plan', type, blob });
    const miniPlan = await creerMiniature(blob);
    pl.miniatureId = nouvelId();
    medias.push({ id: pl.miniatureId, role: 'miniature', type: miniPlan.type || 'image/jpeg', blob: miniPlan });
  }
  for (const ph of d.photos) {
    progression(`Vérification des images (${++n}/${total})…`);
    const { blob, type } = await lireMedia(ph.mediaId, 'photo');
    medias.push({ id: ph.mediaId, role: 'photo', type, blob });
    const mini = await creerMiniature(blob);
    ph.miniatureId = nouvelId();
    medias.push({ id: ph.miniatureId, role: 'miniature', type: mini.type || 'image/jpeg', blob: mini });
  }

  return { ...d, medias, manifest };
}

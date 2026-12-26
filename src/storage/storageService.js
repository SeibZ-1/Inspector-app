// storageService : SEUL module autorisé à lire, écrire ou supprimer des données.
//
// Le reste de l'application n'importe jamais IndexedDB ni `idb` directement.
// Pour changer de stockage plus tard (Capacitor, par exemple), il suffira
// de réécrire ce fichier en gardant les mêmes fonctions.

import { openDB } from 'idb';
import { normaliserAnnotations } from '../domain/annotations.js';
import { DB_NAME, MIGRATIONS, STORES as S } from './schema.js';
import { CATEGORIES_DE_DEPART, STATUT_PAR_DEFAUT, criticite as trouverCriticite } from '../domain/constants.js';
import { nouvelId } from '../domain/format.js';

/* ------------------------------------------------------------------ */
/* Erreurs                                                             */
/* ------------------------------------------------------------------ */

export class StorageError extends Error {
  constructor(message, cause) {
    super(message);
    this.name = 'StorageError';
    this.cause = cause;
  }
}

/** Levée quand l'appareil n'a plus assez d'espace. */
export class StorageQuotaError extends StorageError {
  constructor(cause) {
    super(
      "L'espace de stockage de l'appareil est plein. Votre saisie est conservée à l'écran : " +
        'libérez de la place (exportez puis supprimez un ancien projet, ou purgez ses photos), puis réessayez.',
      cause,
    );
    this.name = 'StorageQuotaError';
  }
}

/** Levée quand une donnée saisie ne respecte pas une règle (message affichable tel quel). */
export class ValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ValidationError';
  }
}

function traduireErreur(e) {
  if (e instanceof StorageError || e instanceof ValidationError) return e;
  const nom = e?.name || e?.inner?.name;
  if (nom === 'QuotaExceededError' || /quota/i.test(e?.message || '')) return new StorageQuotaError(e);
  return new StorageError("Erreur d'enregistrement sur l'appareil : " + (e?.message || String(e)), e);
}

/** Exécute fn et convertit les erreurs techniques en messages compréhensibles. */
async function protege(fn) {
  try {
    return await fn();
  } catch (e) {
    throw traduireErreur(e);
  }
}

/* ------------------------------------------------------------------ */
/* Ouverture de la base et migrations                                  */
/* ------------------------------------------------------------------ */

let db = null;
const ecouteurs = new Set();
const maintenant = () => new Date().toISOString();

function signaler(evenement) {
  for (const fn of ecouteurs) fn(evenement);
}

/**
 * Ouvre la base et applique les migrations nécessaires, dans l'ordre.
 * Options utilisées par les tests : nom de base et liste de migrations.
 */
export async function init({ name = DB_NAME, migrations = MIGRATIONS } = {}) {
  if (db) return;
  db = await protege(() =>
    openDB(name, migrations.length, {
      upgrade(base, ancienneVersion, nouvelleVersion, tx) {
        // Les migrations sont enchaînées sans quitter la transaction de mise à niveau.
        let suite = Promise.resolve();
        for (let v = ancienneVersion; v < nouvelleVersion; v++) {
          suite = suite.then(() => migrations[v](base, tx, ancienneVersion));
        }
        return suite;
      },
      blocked() {
        signaler({ type: 'bloque' });
      },
      blocking() {
        // Une version plus récente de l'application veut mettre la base à niveau
        // (autre onglet) : on libère la base et on demande de recharger.
        db?.close();
        db = null;
        signaler({ type: 'versionchange' });
      },
      terminated() {
        db = null;
        signaler({ type: 'ferme' });
      },
    }),
  );
}

/** Ferme la base (utilisé par les tests). */
export function close() {
  db?.close();
  db = null;
}

/** Abonnement aux événements de la base (versionchange, bloque, ferme). */
export function onEvent(fn) {
  ecouteurs.add(fn);
  return () => ecouteurs.delete(fn);
}

function base() {
  if (!db) throw new StorageError("La base de données n'est pas ouverte. Rechargez l'application.");
  return db;
}

/** Transaction en écriture, durabilité stricte (données écrites sur le disque avant confirmation). */
function ecriture(stores) {
  return base().transaction(stores, 'readwrite', { durability: 'strict' });
}

/**
 * Exécute fn(tx) dans UNE transaction en écriture.
 * Si fn échoue (règle non respectée, erreur), la transaction est annulée :
 * rien n'est enregistré à moitié.
 */
async function enTransaction(stores, fn) {
  const tx = ecriture(stores);
  tx.done.catch(() => {}); // l'erreur est traitée ci-dessous
  let resultat;
  try {
    resultat = await fn(tx);
  } catch (e) {
    try {
      tx.abort();
    } catch {
      /* déjà terminée */
    }
    throw e;
  }
  await tx.done;
  return resultat;
}

/* ------------------------------------------------------------------ */
/* Persistance et espace disque                                        */
/* ------------------------------------------------------------------ */

/** Demande au navigateur de ne pas effacer les données automatiquement. */
export async function requestPersistence() {
  const st = globalThis.navigator?.storage;
  if (!st?.persist) return { supported: false, persisted: false };
  try {
    let persisted = await st.persisted();
    if (!persisted) persisted = await st.persist();
    return { supported: true, persisted };
  } catch {
    return { supported: true, persisted: false };
  }
}

/** Espace utilisé et disponible, ou null si le navigateur ne le dit pas. */
export async function getEstimate() {
  const st = globalThis.navigator?.storage;
  if (!st?.estimate) return null;
  try {
    const { usage, quota } = await st.estimate();
    return { usage, quota };
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* Paramètres généraux                                                 */
/* ------------------------------------------------------------------ */

export function getSetting(key, valeurParDefaut = null) {
  return protege(async () => {
    const r = await base().get(S.settings, key);
    return r ? r.value : valeurParDefaut;
  });
}

export function setSetting(key, value) {
  return protege(async () => {
    return enTransaction([S.settings], async (tx) => {
      await tx.store.put({ key, value });
    });
  });
}

/* ------------------------------------------------------------------ */
/* Projets                                                             */
/* ------------------------------------------------------------------ */

const CHAMPS_PROJET = ['nom', 'localisation', 'dateVisite', 'auteur', 'participants', 'description'];

function nettoyerChampsProjet(donnees) {
  const r = {};
  for (const c of CHAMPS_PROJET) if (c in donnees) r[c] = String(donnees[c] ?? '');
  if ('nom' in r) {
    r.nom = r.nom.trim();
    if (!r.nom) throw new ValidationError('Le nom du projet est obligatoire.');
  }
  return r;
}

function nettoyerCategories(categories) {
  const vues = new Set();
  return categories.map((c) => {
    const cat = typeof c === 'string' ? { id: nouvelId(), nom: c } : { id: c.id || nouvelId(), nom: c.nom };
    cat.nom = String(cat.nom ?? '').trim();
    if (!cat.nom) throw new ValidationError('Une catégorie ne peut pas avoir un nom vide.');
    const cle = cat.nom.toLocaleLowerCase('fr');
    if (vues.has(cle)) throw new ValidationError(`La catégorie « ${cat.nom} » existe déjà.`);
    vues.add(cle);
    return cat;
  });
}

/** Met à jour la date de dernière modification du projet (rappel des 2 mois). */
async function toucher(tx, projectId, date = maintenant()) {
  const store = tx.objectStore(S.projects);
  const p = await store.get(projectId);
  if (p) {
    p.modifieLe = date;
    await store.put(p);
  }
}

/** Liste des projets avec le nombre de constats, du plus récemment modifié au plus ancien. */
export function listProjects() {
  return protege(async () => {
    const tx = base().transaction([S.projects, S.constats, S.drafts]);
    const projets = await tx.objectStore(S.projects).getAll();
    const idxConstats = tx.objectStore(S.constats).index('projectId');
    const idxDrafts = tx.objectStore(S.drafts).index('projectId');
    const resultat = [];
    for (const p of projets) {
      resultat.push({
        ...p,
        nbConstats: await idxConstats.count(p.id),
        aBrouillon: (await idxDrafts.count(p.id)) > 0,
      });
    }
    await tx.done;
    return resultat.sort((a, b) => b.modifieLe.localeCompare(a.modifieLe));
  });
}

export function getProject(id) {
  return protege(() => base().get(S.projects, id));
}

/** Crée un projet. Les catégories de départ sont copiées si aucune n'est fournie. */
export function createProject(donnees) {
  return protege(async () => {
    const champs = nettoyerChampsProjet({ nom: '', ...donnees });
    const date = maintenant();
    const projet = {
      id: nouvelId(),
      nom: champs.nom,
      localisation: champs.localisation ?? '',
      dateVisite: champs.dateVisite || date.slice(0, 10),
      auteur: champs.auteur ?? '',
      participants: champs.participants ?? '',
      description: champs.description ?? '',
      categories: nettoyerCategories(donnees.categories ?? CATEGORIES_DE_DEPART),
      compteurConstats: 0, // dernier numéro attribué ; jamais diminué par une suppression
      creeLe: date,
      modifieLe: date,
      dernierExportZip: null,
      dernierRapport: null,
    };
    return enTransaction([S.projects, S.settings], async (tx) => {
      await tx.objectStore(S.projects).add(projet);
      if (projet.auteur.trim())
        await tx.objectStore(S.settings).put({ key: 'dernierAuteur', value: projet.auteur.trim() });
      return projet;
    });
  });
}

/** Nombre de constats (et brouillons) par catégorie : { [categorieId]: nombre }. */
export function countConstatsByCategory(projectId) {
  return protege(async () => {
    const tx = base().transaction([S.constats, S.drafts]);
    const constats = await tx.objectStore(S.constats).index('projectId').getAll(projectId);
    const drafts = await tx.objectStore(S.drafts).index('projectId').getAll(projectId);
    await tx.done;
    const n = {};
    for (const c of constats) if (c.categorieId) n[c.categorieId] = (n[c.categorieId] || 0) + 1;
    for (const d of drafts) {
      const id = d.donnees.categorieId;
      // Un brouillon d'un constat existant ne compte pas deux fois s'il garde la même catégorie
      const original = d.constatId && constats.find((c) => c.id === d.constatId);
      if (id && (!original || original.categorieId !== id)) n[id] = (n[id] || 0) + 1;
    }
    return n;
  });
}

/**
 * Modifie un projet.
 * @param {string} id
 * @param {object} modifs  champs du projet, et éventuellement :
 *   - categories : nouvelle liste complète [{id?, nom}]
 *   - reaffectations : { [idCategorieSupprimee]: idCategorieDeRemplacement }
 * Une catégorie supprimée encore utilisée DOIT avoir une réaffectation, sinon rien n'est modifié.
 */
export function updateProject(id, modifs) {
  return protege(async () => {
    const champs = nettoyerChampsProjet(modifs);
    return enTransaction([S.projects, S.constats, S.drafts, S.settings], async (tx) => {
      const store = tx.objectStore(S.projects);
      const projet = await store.get(id);
      if (!projet) throw new ValidationError("Ce projet n'existe plus.");
      Object.assign(projet, champs);
      const date = maintenant();

      if (modifs.categories) {
        const nouvelles = nettoyerCategories(modifs.categories);
        const idsRestants = new Set(nouvelles.map((c) => c.id));
        const reaff = { ...(modifs.reaffectations || {}) };
        for (const [ancien, nouveau] of Object.entries(reaff)) {
          if (!idsRestants.has(nouveau))
            throw new ValidationError('La catégorie de réaffectation choisie n’existe pas.');
          if (idsRestants.has(ancien)) delete reaff[ancien];
        }
        const constats = await tx.objectStore(S.constats).index('projectId').getAll(id);
        for (const c of constats) {
          if (c.categorieId && !idsRestants.has(c.categorieId)) {
            const remplacement = reaff[c.categorieId];
            if (!remplacement) {
              const nom = projet.categories.find((k) => k.id === c.categorieId)?.nom ?? '?';
              throw new ValidationError(
                `La catégorie « ${nom} » est utilisée : choisissez une catégorie de réaffectation.`,
              );
            }
            c.categorieId = remplacement;
            c.modifieLe = date;
            await tx.objectStore(S.constats).put(c);
          }
        }
        const drafts = await tx.objectStore(S.drafts).index('projectId').getAll(id);
        for (const d of drafts) {
          const cat = d.donnees.categorieId;
          if (cat && !idsRestants.has(cat)) {
            d.donnees.categorieId = reaff[cat] ?? null;
            await tx.objectStore(S.drafts).put(d);
          }
        }
        projet.categories = nouvelles;
      }

      projet.modifieLe = date;
      await store.put(projet);
      if (projet.auteur?.trim())
        await tx.objectStore(S.settings).put({ key: 'dernierAuteur', value: projet.auteur.trim() });
      return projet;
    });
  });
}

/**
 * Enregistre la date d'un export (« zip » ou « rapport »).
 * Un export n'est PAS une modification : le rappel des 2 mois n'est pas remis à zéro.
 */
export function markExported(projectId, type) {
  return protege(async () => {
    const champ = type === 'zip' ? 'dernierExportZip' : type === 'rapport' ? 'dernierRapport' : null;
    if (!champ) throw new StorageError('Type d’export inconnu : ' + type);
    return enTransaction([S.projects], async (tx) => {
      const p = await tx.store.get(projectId);
      if (p) {
        p[champ] = maintenant();
        await tx.store.put(p);
      }
    });
  });
}

/** Supprime le projet, ses constats, plans, photos, médias et brouillons. */
export function deleteProject(id) {
  return protege(async () => {
    return enTransaction([S.projects, S.plans, S.constats, S.photos, S.media, S.drafts], async (tx) => {
      for (const nom of [S.plans, S.constats, S.photos, S.media, S.drafts]) {
        const idx = tx.objectStore(nom).index('projectId');
        for (const cle of await idx.getAllKeys(id)) await tx.objectStore(nom).delete(cle);
      }
      await tx.objectStore(S.projects).delete(id);
    });
  });
}

/* ------------------------------------------------------------------ */
/* Constats                                                            */
/* ------------------------------------------------------------------ */

export function listConstats(projectId) {
  return protege(() => base().getAllFromIndex(S.constats, 'projectId', projectId));
}

export function getConstat(id) {
  return protege(() => base().get(S.constats, id));
}

async function supprimerMediasPhoto(tx, ph) {
  if (ph.mediaId) await tx.objectStore(S.media).delete(ph.mediaId);
  if (ph.miniatureId) await tx.objectStore(S.media).delete(ph.miniatureId);
}

/** Supprime les photos (et leurs médias) appartenant à ownerId, sauf celles de `garder`. */
async function supprimerPhotos(tx, ownerId, garder = new Set()) {
  const photos = tx.objectStore(S.photos);
  for (const ph of await photos.index('ownerId').getAll(ownerId)) {
    if (garder.has(ph.id)) continue;
    await supprimerMediasPhoto(tx, ph);
    await photos.delete(ph.id);
  }
}

/** Supprime un constat et ses photos. Son numéro n'est jamais réattribué. */
export function deleteConstat(id) {
  return protege(async () => {
    return enTransaction([S.projects, S.constats, S.photos, S.media, S.drafts], async (tx) => {
      const c = await tx.objectStore(S.constats).get(id);
      if (!c) return;
      await supprimerPhotos(tx, id);
      // Un éventuel brouillon de modification de ce constat disparaît avec lui
      for (const d of await tx.objectStore(S.drafts).index('projectId').getAll(c.projectId)) {
        if (d.constatId === id) {
          await supprimerPhotos(tx, d.id);
          await tx.objectStore(S.drafts).delete(d.id);
        }
      }
      await tx.objectStore(S.constats).delete(id);
      await toucher(tx, c.projectId);
    });
  });
}

/* ------------------------------------------------------------------ */
/* Brouillons de constat (un seul par projet)                          */
/* ------------------------------------------------------------------ */
//
// Un brouillon contient une copie de travail des champs du constat.
// Il est enregistré à chaque modification. Le constat réel (s'il existe)
// n'est modifié qu'à la validation (commitDraft).

const CHAMPS_CONSTAT = [
  'description',
  'sousLocalisation',
  'categorieId',
  'criticite',
  'statut',
  'position',
  'photoIds',
];

function donneesVides() {
  return {
    description: '',
    sousLocalisation: '',
    categorieId: null,
    criticite: null,
    statut: STATUT_PAR_DEFAUT,
    position: null,
    photoIds: [],
    // Annotations modifiées dans le brouillon : { [photoId]: [...] }. Appliquées à la validation.
    annotations: {},
  };
}

/** Le brouillon en cours du projet, ou null. */
export function getDraft(projectId) {
  return protege(async () => {
    const liste = await base().getAllFromIndex(S.drafts, 'projectId', projectId);
    return liste[0] ?? null;
  });
}

/**
 * Commence un nouveau constat : réserve le numéro suivant et crée le brouillon.
 * Le numéro est enregistré dans le projet (compteur) pour ne jamais être réattribué.
 */
export function startNewDraft(projectId) {
  return protege(async () => {
    return enTransaction([S.projects, S.drafts], async (tx) => {
      if ((await tx.objectStore(S.drafts).index('projectId').count(projectId)) > 0) {
        throw new ValidationError('Un brouillon est déjà en cours pour ce projet.');
      }
      const projet = await tx.objectStore(S.projects).get(projectId);
      if (!projet) throw new ValidationError("Ce projet n'existe plus.");
      projet.compteurConstats += 1; // réservation du numéro (ne compte pas comme une modification)
      await tx.objectStore(S.projects).put(projet);
      const date = maintenant();
      const draft = {
        id: nouvelId(),
        projectId,
        constatId: null,
        numero: projet.compteurConstats,
        creeLe: date, // date et heure de création du constat
        majLe: date,
        donnees: donneesVides(),
      };
      await tx.objectStore(S.drafts).add(draft);
      return draft;
    });
  });
}

/** Commence la modification d'un constat existant (le constat reste intact jusqu'à validation). */
export function startEditDraft(constatId) {
  return protege(async () => {
    return enTransaction([S.constats, S.drafts], async (tx) => {
      const c = await tx.objectStore(S.constats).get(constatId);
      if (!c) throw new ValidationError("Ce constat n'existe plus.");
      if ((await tx.objectStore(S.drafts).index('projectId').count(c.projectId)) > 0) {
        throw new ValidationError('Un brouillon est déjà en cours pour ce projet.');
      }
      const donnees = donneesVides();
      for (const k of CHAMPS_CONSTAT) if (k in c) donnees[k] = structuredClone(c[k]);
      const draft = {
        id: nouvelId(),
        projectId: c.projectId,
        constatId: c.id,
        numero: c.numero,
        creeLe: c.creeLe,
        majLe: maintenant(),
        donnees,
      };
      await tx.objectStore(S.drafts).add(draft);
      return draft;
    });
  });
}

/** Enregistre l'état courant du brouillon (appelé automatiquement à chaque saisie). */
export function saveDraft(draft) {
  return protege(async () => {
    return enTransaction([S.drafts], async (tx) => {
      if (!(await tx.store.get(draft.id)))
        throw new ValidationError("Ce brouillon n'existe plus (abandonné ou validé ailleurs).");
      const copie = { ...draft, majLe: maintenant(), donnees: { ...draft.donnees } };
      await tx.store.put(copie);
      return copie;
    });
  });
}

/** Valide le brouillon : crée ou remplace le constat, puis supprime le brouillon. */
export function commitDraft(draftId) {
  return protege(async () => {
    return enTransaction([S.projects, S.constats, S.drafts, S.photos, S.media, S.plans], async (tx) => {
      const draft = await tx.objectStore(S.drafts).get(draftId);
      if (!draft) throw new ValidationError("Ce brouillon n'existe plus.");
      const d = draft.donnees;
      if (!trouverCriticite(d.criticite))
        throw new ValidationError('Choisissez une criticité avant d’enregistrer le constat.');
      const projet = await tx.objectStore(S.projects).get(draft.projectId);
      if (!projet) throw new ValidationError("Ce projet n'existe plus.");
      if (d.categorieId && !projet.categories.some((c) => c.id === d.categorieId)) d.categorieId = null;
      if (d.position && !(await tx.objectStore(S.plans).get(d.position.planId))) d.position = null;

      const date = maintenant();
      const id = draft.constatId ?? nouvelId();
      const constat = {
        id,
        projectId: draft.projectId,
        numero: draft.numero,
        creeLe: draft.creeLe,
        modifieLe: date,
        description: d.description ?? '',
        sousLocalisation: d.sousLocalisation ?? '',
        categorieId: d.categorieId ?? null,
        criticite: d.criticite,
        statut: d.statut || STATUT_PAR_DEFAUT,
        position: d.position ?? null,
        photoIds: [...(d.photoIds ?? [])],
      };

      // Photos : celles ajoutées dans le brouillon passent au constat ;
      // celles retirées dans le brouillon sont supprimées maintenant.
      const garder = new Set(constat.photoIds);
      const photos = tx.objectStore(S.photos);
      for (const ph of await photos.index('ownerId').getAll(draft.id)) {
        if (garder.has(ph.id)) await photos.put({ ...ph, ownerId: id });
      }
      await supprimerPhotos(tx, draft.id);
      await supprimerPhotos(tx, id, garder);
      // Annotations modifiées dans le brouillon
      for (const [photoId, annotations] of Object.entries(d.annotations ?? {})) {
        if (!garder.has(photoId)) continue;
        const ph = await photos.get(photoId);
        if (ph) await photos.put({ ...ph, annotations: normaliserAnnotations(annotations) });
      }

      await tx.objectStore(S.constats).put(constat);
      await tx.objectStore(S.drafts).delete(draft.id);
      projet.modifieLe = date;
      await tx.objectStore(S.projects).put(projet);
      return constat;
    });
  });
}

/**
 * Abandonne le brouillon. Pour un nouveau constat, le numéro réservé est rendu
 * seulement si aucun autre constat n'a été commencé depuis (pas de trou inutile).
 */
export function discardDraft(draftId) {
  return protege(async () => {
    return enTransaction([S.projects, S.drafts, S.photos, S.media], async (tx) => {
      const draft = await tx.objectStore(S.drafts).get(draftId);
      if (!draft) return;
      await supprimerPhotos(tx, draft.id);
      if (!draft.constatId) {
        const projet = await tx.objectStore(S.projects).get(draft.projectId);
        if (projet && projet.compteurConstats === draft.numero) {
          projet.compteurConstats -= 1;
          await tx.objectStore(S.projects).put(projet);
        }
      }
      await tx.objectStore(S.drafts).delete(draft.id);
    });
  });
}

/** Vrai si le brouillon diffère du constat d'origine (ou contient une saisie, pour un nouveau). */
export function draftHasChanges(draft, constatOriginal = null) {
  const ref = constatOriginal ? constatOriginal : donneesVides();
  const annotationsModifiees = Object.keys(draft.donnees.annotations ?? {}).some((id) =>
    (draft.donnees.photoIds ?? []).includes(id),
  );
  return (
    annotationsModifiees ||
    CHAMPS_CONSTAT.some(
      (k) => JSON.stringify(draft.donnees[k] ?? null) !== JSON.stringify(ref[k] ?? (k === 'photoIds' ? [] : null)),
    )
  );
}

/* ------------------------------------------------------------------ */
/* Photos                                                              */
/* ------------------------------------------------------------------ */
//
// Une photo ajoutée pendant la saisie appartient au BROUILLON (ownerId = id du brouillon).
// À la validation, elle passe au constat ; si le brouillon est abandonné, elle est supprimée.
// Une photo retirée du brouillon n'est réellement supprimée qu'à la validation.

/**
 * Ajoute une photo (déjà compressée) au brouillon, en une seule transaction.
 * @param {string} draftId
 * @param {{blob: Blob, largeur: number, hauteur: number, miniature: Blob}} image
 * @returns {Promise<{photo: object, draft: object}>}
 */
export function addPhotoToDraft(draftId, { blob, largeur, hauteur, miniature }) {
  return protege(() =>
    enTransaction([S.drafts, S.photos, S.media], async (tx) => {
      const draft = await tx.objectStore(S.drafts).get(draftId);
      if (!draft) throw new ValidationError("Ce brouillon n'existe plus.");
      const date = maintenant();
      const photo = {
        id: nouvelId(),
        projectId: draft.projectId,
        ownerId: draft.id,
        mediaId: nouvelId(),
        miniatureId: nouvelId(),
        type: blob.type || 'image/jpeg',
        largeur,
        hauteur,
        ajouteLe: date,
        annotations: [], // calque vectoriel (étape 5)
        masquee: false,
      };
      await tx
        .objectStore(S.media)
        .add({ id: photo.mediaId, projectId: draft.projectId, role: 'photo', type: photo.type, blob });
      await tx.objectStore(S.media).add({
        id: photo.miniatureId,
        projectId: draft.projectId,
        role: 'miniature',
        type: miniature.type,
        blob: miniature,
      });
      await tx.objectStore(S.photos).add(photo);
      draft.donnees.photoIds = [...(draft.donnees.photoIds ?? []), photo.id];
      draft.majLe = date;
      await tx.objectStore(S.drafts).put(draft);
      return { photo, draft };
    }),
  );
}

/** Métadonnées des photos demandées, dans le même ordre (les photos introuvables sont ignorées). */
export function getPhotos(ids) {
  return protege(async () => {
    const tx = base().transaction(S.photos);
    const res = [];
    for (const id of ids ?? []) {
      const ph = await tx.store.get(id);
      if (ph) res.push(ph);
    }
    await tx.done;
    return res;
  });
}

/** Image « originale » de l'application (JPEG compressé). */
export function getPhotoBlob(photoId) {
  return protege(async () => {
    const ph = await base().get(S.photos, photoId);
    if (!ph) return null;
    return (await base().get(S.media, ph.mediaId))?.blob ?? null;
  });
}

/** Miniature (pour les listes) ; à défaut, l'image complète. */
export function getThumbnailBlob(photoId) {
  return protege(async () => {
    const ph = await base().get(S.photos, photoId);
    if (!ph) return null;
    const m =
      (ph.miniatureId && (await base().get(S.media, ph.miniatureId))) || (await base().get(S.media, ph.mediaId));
    return m?.blob ?? null;
  });
}

/**
 * Masquage RGPD : remplace DÉFINITIVEMENT l'image et sa miniature par la version masquée.
 * Aucune version non masquée ne subsiste dans l'application (même enregistrement écrasé).
 * Appliqué immédiatement, y compris pour une photo de brouillon.
 * Le projet est marqué modifié : un nouvel export .zip est nécessaire avant une purge.
 */
export function maskPhoto(photoId, { blob, miniature }) {
  return protege(() =>
    enTransaction([S.projects, S.photos, S.media], async (tx) => {
      const ph = await tx.objectStore(S.photos).get(photoId);
      if (!ph) throw new ValidationError("Cette photo n'existe plus.");
      const media = tx.objectStore(S.media);
      await media.put({
        id: ph.mediaId,
        projectId: ph.projectId,
        role: 'photo',
        type: blob.type || 'image/jpeg',
        blob,
      });
      if (ph.miniatureId) {
        await media.put({
          id: ph.miniatureId,
          projectId: ph.projectId,
          role: 'miniature',
          type: miniature.type,
          blob: miniature,
        });
      }
      const maj = { ...ph, type: blob.type || 'image/jpeg', masquee: true, masqueeLe: maintenant() };
      await tx.objectStore(S.photos).put(maj);
      await toucher(tx, ph.projectId);
      return maj;
    }),
  );
}

/** Nombre de photos du projet (constats et brouillon). */
export function countPhotos(projectId) {
  return protege(() => base().countFromIndex(S.photos, 'projectId', projectId));
}

/**
 * Purge : supprime toutes les photos du projet et leurs médias (annotations comprises).
 * Les textes et les plans sont conservés. C'est une modification du projet.
 * Refusée si aucun export .zip n'a été fait depuis la dernière modification.
 */
export function purgePhotos(projectId) {
  return protege(() =>
    enTransaction([S.projects, S.constats, S.drafts, S.photos, S.media], async (tx) => {
      const projet = await tx.objectStore(S.projects).get(projectId);
      if (!projet) throw new ValidationError("Ce projet n'existe plus.");
      if (!purgeAutorisee(projet)) {
        throw new ValidationError('Exportez d’abord le projet (.zip) : aucun export depuis la dernière modification.');
      }
      const photos = tx.objectStore(S.photos);
      for (const ph of await photos.index('projectId').getAll(projectId)) {
        await supprimerMediasPhoto(tx, ph);
        await photos.delete(ph.id);
      }
      const date = maintenant();
      for (const c of await tx.objectStore(S.constats).index('projectId').getAll(projectId)) {
        if (c.photoIds?.length) await tx.objectStore(S.constats).put({ ...c, photoIds: [], modifieLe: date });
      }
      for (const d of await tx.objectStore(S.drafts).index('projectId').getAll(projectId)) {
        if (d.donnees.photoIds?.length)
          await tx.objectStore(S.drafts).put({ ...d, donnees: { ...d.donnees, photoIds: [] } });
      }
      projet.modifieLe = date;
      await tx.objectStore(S.projects).put(projet);
    }),
  );
}

/** Vrai si un export .zip a été fait depuis la dernière modification. */
export function purgeAutorisee(projet) {
  return !!projet?.dernierExportZip && projet.dernierExportZip >= projet.modifieLe;
}

/* ------------------------------------------------------------------ */
/* Sauvegarde : extraction et restauration d'un projet complet         */
/* ------------------------------------------------------------------ */

/**
 * Toutes les données validées du projet, pour l'export .zip.
 * Les brouillons et les miniatures (recalculées à l'import) ne sont pas inclus.
 */
export function extractProject(projectId) {
  return protege(async () => {
    const tx = base().transaction([S.projects, S.constats, S.plans, S.photos, S.media, S.drafts]);
    const projet = await tx.objectStore(S.projects).get(projectId);
    if (!projet) throw new ValidationError("Ce projet n'existe plus.");
    const constats = await tx.objectStore(S.constats).index('projectId').getAll(projectId);
    const plans = await tx.objectStore(S.plans).index('projectId').getAll(projectId);
    const idsConstats = new Set(constats.map((c) => c.id));
    const photos = (await tx.objectStore(S.photos).index('projectId').getAll(projectId)).filter((p) =>
      idsConstats.has(p.ownerId),
    );
    const besoin = new Set([...photos.map((p) => p.mediaId), ...plans.map((p) => p.mediaId)]);
    const medias = [];
    for (const id of besoin) {
      const m = await tx.objectStore(S.media).get(id);
      if (m) medias.push({ id: m.id, role: m.role, type: m.type, blob: m.blob });
    }
    const aBrouillon = (await tx.objectStore(S.drafts).index('projectId').count(projectId)) > 0;
    await tx.done;
    return {
      projet,
      constats,
      plans: plans.sort((a, b) => a.ordre - b.ordre).map(({ miniatureId, ...p }) => p),
      photos: photos.map(({ miniatureId, ...p }) => p),
      medias,
      aBrouillon,
    };
  });
}

/**
 * Restaure un projet exporté, en UNE transaction (un import interrompu ne modifie rien).
 * Les données doivent avoir été vérifiées avant (voir sauvegarde.js).
 * Si le projet (ou un de ses éléments) existe déjà, une COPIE est créée :
 * nouveaux identifiants internes, nom suivi de « (copie) », numéros inchangés.
 * Jamais de fusion ni de remplacement.
 * @param {{projet, constats, plans, photos, medias}} d  photos avec miniatureId, medias avec blob
 */
export function importProject(d) {
  return protege(() =>
    enTransaction([S.projects, S.constats, S.plans, S.photos, S.media], async (tx) => {
      const existe = async (store, id) => id != null && (await tx.objectStore(store).getKey(id)) !== undefined;
      const projetExiste = await existe(S.projects, d.projet.id);
      let conflit = projetExiste;
      const verifs = [
        ...d.constats.map((x) => [S.constats, x.id]),
        ...d.plans.map((x) => [S.plans, x.id]),
        ...d.photos.map((x) => [S.photos, x.id]),
        ...d.medias.map((x) => [S.media, x.id]),
      ];
      for (const [store, id] of verifs) {
        if (conflit) break;
        conflit = await existe(store, id);
      }

      // Table de correspondance des identifiants (identité s'il n'y a pas de conflit)
      const ids = new Map();
      const nid = (ancien) => {
        if (ancien == null) return ancien;
        if (!conflit) return ancien;
        if (!ids.has(ancien)) ids.set(ancien, nouvelId());
        return ids.get(ancien);
      };

      const date = maintenant();
      const projet = {
        ...d.projet,
        id: nid(d.projet.id),
        nom: projetExiste ? `${d.projet.nom} (copie)` : d.projet.nom,
        compteurConstats: Math.max(d.projet.compteurConstats || 0, ...d.constats.map((c) => c.numero), 0),
        creeLe: date,
        modifieLe: date,
        dernierExportZip: date, // le .zip importé est une sauvegarde de cet état
        dernierRapport: null,
      };
      await tx.objectStore(S.projects).add(projet);
      for (const m of d.medias) {
        await tx
          .objectStore(S.media)
          .add({ id: nid(m.id), projectId: projet.id, role: m.role, type: m.type, blob: m.blob });
      }
      for (const pl of d.plans) {
        await tx.objectStore(S.plans).add({
          ...pl,
          id: nid(pl.id),
          projectId: projet.id,
          mediaId: nid(pl.mediaId),
          miniatureId: nid(pl.miniatureId),
        });
      }
      for (const ph of d.photos) {
        await tx.objectStore(S.photos).add({
          ...ph,
          id: nid(ph.id),
          projectId: projet.id,
          ownerId: nid(ph.ownerId),
          mediaId: nid(ph.mediaId),
          miniatureId: nid(ph.miniatureId),
        });
      }
      for (const c of d.constats) {
        await tx.objectStore(S.constats).add({
          ...c,
          id: nid(c.id),
          projectId: projet.id,
          photoIds: (c.photoIds ?? []).map(nid),
          position: c.position ? { ...c.position, planId: nid(c.position.planId) } : null,
        });
      }
      return projet;
    }),
  );
}

/* ------------------------------------------------------------------ */
/* Plans des lieux                                                     */
/* ------------------------------------------------------------------ */
//
// Le plan est conservé dans sa résolution d'origine (aucune compression).
// Une miniature est stockée à part pour les listes. Les positions des constats
// sont relatives (0 à 1), indépendantes de la taille d'affichage.

/** Plans du projet, dans l'ordre choisi. */
export function listPlans(projectId) {
  return protege(async () =>
    (await base().getAllFromIndex(S.plans, 'projectId', projectId)).sort((a, b) => a.ordre - b.ordre),
  );
}

export function getPlan(planId) {
  return protege(() => base().get(S.plans, planId));
}

/** Image d'origine du plan. */
export function getPlanBlob(planId) {
  return protege(async () => {
    const pl = await base().get(S.plans, planId);
    return pl ? ((await base().get(S.media, pl.mediaId))?.blob ?? null) : null;
  });
}

/** Miniature du plan (à défaut, l'image d'origine). */
export function getPlanThumbnailBlob(planId) {
  return protege(async () => {
    const pl = await base().get(S.plans, planId);
    if (!pl) return null;
    const m =
      (pl.miniatureId && (await base().get(S.media, pl.miniatureId))) || (await base().get(S.media, pl.mediaId));
    return m?.blob ?? null;
  });
}

function nomPlanValide(nom) {
  const n = String(nom ?? '').trim();
  if (!n) throw new ValidationError('Le nom du plan est obligatoire.');
  return n;
}

async function ecrireMediasPlan(tx, projectId, image) {
  const mediaId = nouvelId();
  const miniatureId = nouvelId();
  await tx.objectStore(S.media).add({ id: mediaId, projectId, role: 'plan', type: image.type, blob: image.blob });
  await tx
    .objectStore(S.media)
    .add({ id: miniatureId, projectId, role: 'miniature', type: image.miniature.type, blob: image.miniature });
  return { mediaId, miniatureId };
}

/**
 * Ajoute un plan à la fin de la liste.
 * @param {{nom, blob, type, largeur, hauteur, miniature}} image  blob = fichier d'origine
 */
export function addPlan(projectId, image) {
  return protege(() =>
    enTransaction([S.projects, S.plans, S.media], async (tx) => {
      const nom = nomPlanValide(image.nom);
      if (!(await tx.objectStore(S.projects).get(projectId))) throw new ValidationError("Ce projet n'existe plus.");
      const existants = await tx.objectStore(S.plans).index('projectId').getAll(projectId);
      const plan = {
        id: nouvelId(),
        projectId,
        nom,
        ordre: existants.reduce((m, p) => Math.max(m, p.ordre), 0) + 1,
        type: image.type,
        largeur: image.largeur,
        hauteur: image.hauteur,
        ajouteLe: maintenant(),
        ...(await ecrireMediasPlan(tx, projectId, image)),
      };
      await tx.objectStore(S.plans).add(plan);
      await toucher(tx, projectId);
      return plan;
    }),
  );
}

export function renamePlan(planId, nom) {
  return protege(() =>
    enTransaction([S.projects, S.plans], async (tx) => {
      const pl = await tx.objectStore(S.plans).get(planId);
      if (!pl) throw new ValidationError("Ce plan n'existe plus.");
      pl.nom = nomPlanValide(nom);
      await tx.objectStore(S.plans).put(pl);
      await toucher(tx, pl.projectId);
      return pl;
    }),
  );
}

/** Remplace l'image du plan. Les positions relatives des constats sont conservées. */
export function replacePlanImage(planId, image) {
  return protege(() =>
    enTransaction([S.projects, S.plans, S.media], async (tx) => {
      const pl = await tx.objectStore(S.plans).get(planId);
      if (!pl) throw new ValidationError("Ce plan n'existe plus.");
      await tx.objectStore(S.media).delete(pl.mediaId);
      if (pl.miniatureId) await tx.objectStore(S.media).delete(pl.miniatureId);
      Object.assign(pl, {
        type: image.type,
        largeur: image.largeur,
        hauteur: image.hauteur,
        ...(await ecrireMediasPlan(tx, pl.projectId, image)),
      });
      await tx.objectStore(S.plans).put(pl);
      await toucher(tx, pl.projectId);
      return pl;
    }),
  );
}

/** Supprime le plan : les constats perdent leur position, ils ne sont jamais supprimés. */
export function deletePlan(planId) {
  return protege(() =>
    enTransaction([S.projects, S.plans, S.media, S.constats, S.drafts], async (tx) => {
      const pl = await tx.objectStore(S.plans).get(planId);
      if (!pl) return;
      const date = maintenant();
      for (const c of await tx.objectStore(S.constats).index('projectId').getAll(pl.projectId)) {
        if (c.position?.planId === planId)
          await tx.objectStore(S.constats).put({ ...c, position: null, modifieLe: date });
      }
      for (const d of await tx.objectStore(S.drafts).index('projectId').getAll(pl.projectId)) {
        if (d.donnees.position?.planId === planId) {
          await tx.objectStore(S.drafts).put({ ...d, donnees: { ...d.donnees, position: null } });
        }
      }
      await tx.objectStore(S.media).delete(pl.mediaId);
      if (pl.miniatureId) await tx.objectStore(S.media).delete(pl.miniatureId);
      await tx.objectStore(S.plans).delete(planId);
      await toucher(tx, pl.projectId, date);
    }),
  );
}

/** Nouvel ordre des plans (liste complète des identifiants). */
export function reorderPlans(projectId, ids) {
  return protege(() =>
    enTransaction([S.projects, S.plans], async (tx) => {
      const plans = await tx.objectStore(S.plans).index('projectId').getAll(projectId);
      if (ids.length !== plans.length || !plans.every((p) => ids.includes(p.id))) {
        throw new ValidationError('La liste des plans a changé : rechargez la page.');
      }
      for (const p of plans) await tx.objectStore(S.plans).put({ ...p, ordre: ids.indexOf(p.id) + 1 });
      await toucher(tx, projectId);
    }),
  );
}

/** Numéros des constats (et du brouillon) positionnés sur ce plan. */
export function constatsOnPlan(planId) {
  return protege(async () => {
    const pl = await base().get(S.plans, planId);
    if (!pl) return { constats: [], brouillon: false };
    const constats = (await base().getAllFromIndex(S.constats, 'projectId', pl.projectId)).filter(
      (c) => c.position?.planId === planId,
    );
    const drafts = await base().getAllFromIndex(S.drafts, 'projectId', pl.projectId);
    return {
      constats: constats.map((c) => c.numero).sort((a, b) => a - b),
      brouillon: drafts.some((d) => d.donnees.position?.planId === planId),
    };
  });
}

/* Regroupement pratique pour l'import : `import { storageService } from ...` */
export const storageService = {
  init,
  close,
  onEvent,
  requestPersistence,
  getEstimate,
  getSetting,
  setSetting,
  listProjects,
  getProject,
  createProject,
  updateProject,
  countConstatsByCategory,
  markExported,
  deleteProject,
  listConstats,
  getConstat,
  deleteConstat,
  getDraft,
  startNewDraft,
  startEditDraft,
  saveDraft,
  commitDraft,
  discardDraft,
  draftHasChanges,
  addPhotoToDraft,
  getPhotos,
  getPhotoBlob,
  maskPhoto,
  getThumbnailBlob,
  countPhotos,
  purgePhotos,
  purgeAutorisee,
  extractProject,
  importProject,
  listPlans,
  getPlan,
  getPlanBlob,
  getPlanThumbnailBlob,
  addPlan,
  renamePlan,
  replacePlanImage,
  deletePlan,
  reorderPlans,
  constatsOnPlan,
};

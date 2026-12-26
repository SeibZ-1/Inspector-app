// Schéma versionné de la base IndexedDB.
//
// RÈGLE D'OR : ne jamais modifier une migration déjà publiée.
// Pour faire évoluer la base, AJOUTER une fonction à la fin de MIGRATIONS.
// La version de la base est égale au nombre de migrations.
// Chaque migration reçoit (db, tx) et ne doit faire QUE des opérations IndexedDB
// (pas de fetch, pas de setTimeout), sinon la transaction de mise à niveau se ferme.

export const DB_NAME = 'inspector-app';

export const STORES = {
  settings: 'settings',
  projects: 'projects',
  plans: 'plans',
  constats: 'constats',
  photos: 'photos',
  media: 'media',
  drafts: 'drafts',
};

export const MIGRATIONS = [
  // v1 : création de toutes les tables
  (db) => {
    db.createObjectStore(STORES.settings, { keyPath: 'key' });
    db.createObjectStore(STORES.projects, { keyPath: 'id' });

    const plans = db.createObjectStore(STORES.plans, { keyPath: 'id' });
    plans.createIndex('projectId', 'projectId');

    const constats = db.createObjectStore(STORES.constats, { keyPath: 'id' });
    constats.createIndex('projectId', 'projectId');

    const photos = db.createObjectStore(STORES.photos, { keyPath: 'id' });
    photos.createIndex('projectId', 'projectId');
    photos.createIndex('ownerId', 'ownerId'); // id du constat ou du brouillon

    const media = db.createObjectStore(STORES.media, { keyPath: 'id' });
    media.createIndex('projectId', 'projectId');

    const drafts = db.createObjectStore(STORES.drafts, { keyPath: 'id' });
    drafts.createIndex('projectId', 'projectId');
  },
];

export const DB_VERSION = MIGRATIONS.length;

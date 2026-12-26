import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import JSZip from 'jszip';
import * as st from '../src/storage/storageService.js';
import { construireZip, lireZip, nomFichierZip, FORMAT, FORMAT_VERSION } from '../src/services/sauvegarde.js';
import { nomFichier } from '../src/domain/format.js';

let n = 0;
beforeEach(async () => {
  st.close();
  await st.init({ name: 'sauv-' + n++ });
});
afterEach(() => st.close());

const image = (txt = 'jpeg') => ({
  blob: new Blob([txt], { type: 'image/jpeg' }),
  largeur: 1600,
  hauteur: 1200,
  miniature: new Blob(['mini-' + txt], { type: 'image/jpeg' }),
});
// Outils d'image simulés (le décodage réel se fait dans le navigateur)
const outils = {
  verifierImage: async (b) => {
    if ((await b.text()).startsWith('CASSE')) throw new Error('illisible');
    return { largeur: 10, hauteur: 10 };
  },
  creerMiniature: async (b) => new Blob(['mini'], { type: 'image/jpeg' }),
};

async function projetAvecPhotos() {
  const p = await st.createProject({ nom: 'Dépôt', categories: ['Bruit'] });
  const d = await st.startNewDraft(p.id);
  await st.addPhotoToDraft(d.id, image('A'));
  const { draft } = await st.addPhotoToDraft(d.id, image('B'));
  await st.saveDraft({ ...draft, donnees: { ...draft.donnees, criticite: 'eleve', categorieId: p.categories[0].id } });
  const c = await st.commitDraft(d.id);
  return { p, c };
}

async function zipVersUint8(extraction) {
  return construireZip(extraction, { appVersion: 'test', type: 'uint8array' });
}

describe('photos dans les brouillons', () => {
  it('les photos validées passent au constat', async () => {
    const { c } = await projetAvecPhotos();
    expect(c.photoIds).toHaveLength(2);
    const photos = await st.getPhotos(c.photoIds);
    expect(photos.every((ph) => ph.ownerId === c.id)).toBe(true);
    expect(await (await st.getPhotoBlob(c.photoIds[0])).text()).toBe('A');
    expect(await (await st.getThumbnailBlob(c.photoIds[1])).text()).toBe('mini-B');
  });

  it('abandonner un nouveau constat supprime ses photos', async () => {
    const p = await st.createProject({ nom: 'X' });
    const d = await st.startNewDraft(p.id);
    const { photo } = await st.addPhotoToDraft(d.id, image());
    await st.discardDraft(d.id);
    expect(await st.getPhotos([photo.id])).toHaveLength(0);
    expect(await st.countPhotos(p.id)).toBe(0);
  });

  it('retirer une photo d’un constat existant puis abandonner la conserve', async () => {
    const { p, c } = await projetAvecPhotos();
    const d = await st.startEditDraft(c.id);
    await st.saveDraft({ ...d, donnees: { ...d.donnees, photoIds: [c.photoIds[1]] } });
    await st.discardDraft(d.id);
    expect((await st.getConstat(c.id)).photoIds).toEqual(c.photoIds);
    expect(await st.countPhotos(p.id)).toBe(2);
  });

  it('retirer une photo puis valider la supprime vraiment', async () => {
    const { p, c } = await projetAvecPhotos();
    const d = await st.startEditDraft(c.id);
    const { draft } = await st.addPhotoToDraft(d.id, image('C'));
    const garder = draft.donnees.photoIds.filter((id) => id !== c.photoIds[0]);
    await st.saveDraft({ ...draft, donnees: { ...draft.donnees, photoIds: garder } });
    const apres = await st.commitDraft(d.id);
    expect(apres.photoIds).toEqual(garder);
    expect(await st.countPhotos(p.id)).toBe(2);
    expect(await st.getPhotoBlob(c.photoIds[0])).toBeNull();
  });

  it('supprimer un constat supprime ses photos', async () => {
    const { p, c } = await projetAvecPhotos();
    await st.deleteConstat(c.id);
    expect(await st.countPhotos(p.id)).toBe(0);
  });
});

describe('purge', () => {
  it('est refusée sans export depuis la dernière modification', async () => {
    const { p } = await projetAvecPhotos();
    await expect(st.purgePhotos(p.id)).rejects.toThrow('Exportez');
    expect(await st.countPhotos(p.id)).toBe(2);
  });

  it('supprime les photos et garde les textes après un export', async () => {
    const { p, c } = await projetAvecPhotos();
    await new Promise((r) => setTimeout(r, 5));
    await st.markExported(p.id, 'zip');
    await new Promise((r) => setTimeout(r, 5)); // dates distinctes
    await st.purgePhotos(p.id);
    expect(await st.countPhotos(p.id)).toBe(0);
    const apres = await st.getConstat(c.id);
    expect(apres.photoIds).toEqual([]);
    expect(apres.criticite).toBe('eleve');
    // la purge est une modification : un nouvel export est nécessaire pour purger à nouveau
    expect(st.purgeAutorisee(await st.getProject(p.id))).toBe(false);
  });
});

describe('export et import .zip', () => {
  it('aller-retour complet : le projet importé est identique', async () => {
    const { p, c } = await projetAvecPhotos();
    const ex = await st.extractProject(p.id);
    expect(ex.medias).toHaveLength(2); // pas de miniatures dans le .zip
    const zip = await zipVersUint8(ex);

    // contenu de l'archive
    const z = await JSZip.loadAsync(zip);
    const manifest = JSON.parse(await z.file('manifest.json').async('string'));
    expect(manifest).toMatchObject({ format: FORMAT, formatVersion: FORMAT_VERSION });
    expect(Object.keys(z.files).filter((f) => f.startsWith('media/') && !f.endsWith('/'))).toHaveLength(2);

    // import sur un appareil « vierge »
    await st.deleteProject(p.id);
    const d = await lireZip(zip, outils);
    const importe = await st.importProject(d);
    expect(importe.id).toBe(p.id);
    expect(importe.nom).toBe('Dépôt');
    const [c2] = await st.listConstats(importe.id);
    expect(c2.numero).toBe(c.numero);
    expect(c2.categorieId).toBe(c.categorieId);
    expect(await (await st.getPhotoBlob(c2.photoIds[0])).text()).toBe('A');
    expect(await (await st.getThumbnailBlob(c2.photoIds[0])).text()).toBe('mini');
    // un projet importé peut être purgé sans nouvel export
    expect(st.purgeAutorisee(await st.getProject(importe.id))).toBe(true);
  });

  it('importer un projet déjà présent crée une copie, sans toucher l’original', async () => {
    const { p, c } = await projetAvecPhotos();
    const zip = await zipVersUint8(await st.extractProject(p.id));
    const copie = await st.importProject(await lireZip(zip, outils));
    expect(copie.id).not.toBe(p.id);
    expect(copie.nom).toBe('Dépôt (copie)');
    const [cc] = await st.listConstats(copie.id);
    expect(cc.id).not.toBe(c.id);
    expect(cc.numero).toBe(c.numero);
    expect(cc.photoIds.some((id) => c.photoIds.includes(id))).toBe(false);
    expect((await st.getPhotos(cc.photoIds)).every((ph) => ph.ownerId === cc.id)).toBe(true);
    // l'original est intact
    expect((await st.getConstat(c.id)).photoIds).toEqual(c.photoIds);
    expect(await st.countPhotos(p.id)).toBe(2);
    expect(await st.listProjects()).toHaveLength(2);
  });

  it('le numéro suivant continue après les numéros importés', async () => {
    const { p } = await projetAvecPhotos();
    const zip = await zipVersUint8(await st.extractProject(p.id));
    const copie = await st.importProject(await lireZip(zip, outils));
    expect((await st.startNewDraft(copie.id)).numero).toBe(2);
  });
});

describe('fichiers invalides : rien n’est modifié', () => {
  async function zipModifie(modif) {
    const { p } = await projetAvecPhotos();
    const z = await JSZip.loadAsync(await zipVersUint8(await st.extractProject(p.id)));
    await modif(z);
    return z.generateAsync({ type: 'uint8array' });
  }

  it('fichier qui n’est pas un zip', async () => {
    await expect(lireZip(new Uint8Array([1, 2, 3]), outils)).rejects.toThrow('archive .zip valide');
  });

  it('zip d’une autre application', async () => {
    const z = new JSZip();
    z.file('autre.txt', 'x');
    await expect(lireZip(await z.generateAsync({ type: 'uint8array' }), outils)).rejects.toThrow('pas une sauvegarde');
  });

  it('format plus récent', async () => {
    const zip = await zipModifie(async (z) => {
      const m = JSON.parse(await z.file('manifest.json').async('string'));
      z.file('manifest.json', JSON.stringify({ ...m, formatVersion: FORMAT_VERSION + 1 }));
    });
    await expect(lireZip(zip, outils)).rejects.toThrow('plus récente');
  });

  it('image manquante', async () => {
    const zip = await zipModifie(async (z) => {
      const f = Object.keys(z.files).find((k) => k.startsWith('media/') && !k.endsWith('/'));
      z.remove(f);
    });
    await expect(lireZip(zip, outils)).rejects.toThrow('image est manquante');
  });

  it('image illisible', async () => {
    const zip = await zipModifie(async (z) => {
      const f = Object.keys(z.files).find((k) => k.startsWith('media/') && !k.endsWith('/'));
      z.file(f, 'CASSE');
    });
    await expect(lireZip(zip, outils)).rejects.toThrow('illisible');
  });

  it('numéros de constat en double', async () => {
    const zip = await zipModifie(async (z) => {
      const d = JSON.parse(await z.file('projet.json').async('string'));
      d.constats.push({ ...d.constats[0], id: 'autre', photoIds: [] });
      z.file('projet.json', JSON.stringify(d));
    });
    await expect(lireZip(zip, outils)).rejects.toThrow('utilisé deux fois');
  });

  it('projet.json abîmé', async () => {
    const zip = await zipModifie(async (z) => z.file('projet.json', '{ pas du json'));
    await expect(lireZip(zip, outils)).rejects.toThrow('illisible');
  });

  it('une erreur pendant l’enregistrement annule tout l’import', async () => {
    const { p } = await projetAvecPhotos();
    const d = await lireZip(await zipVersUint8(await st.extractProject(p.id)), outils);
    d.constats.push({ ...d.constats[0] }); // même identifiant : l'écriture échoue en cours de route
    await expect(st.importProject(d)).rejects.toThrow();
    expect(await st.listProjects()).toHaveLength(1);
    expect(await st.countPhotos(p.id)).toBe(2);
  });
});

describe('noms de fichiers', () => {
  it('retire les caractères interdits', () => {
    expect(nomFichier('Site A/B : "hall" <1>?*|')).toBe('Site A B hall 1');
    expect(nomFichier('   ')).toBe('sans nom');
    expect(nomFichierZip({ nom: 'Dépôt: Nord' }, new Date(2026, 11, 26))).toBe('Projet - Dépôt Nord - 2026-12-26.zip');
  });
});

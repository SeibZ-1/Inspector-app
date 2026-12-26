import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { openDB } from 'idb';
import * as st from '../src/storage/storageService.js';
import { MIGRATIONS } from '../src/storage/schema.js';

let n = 0;
beforeEach(async () => {
  st.close();
  await st.init({ name: 'test-' + n++ });
});
afterEach(() => st.close());

const nouveauProjet = (extra = {}) => st.createProject({ nom: 'Entrepôt', auteur: 'M. Dupont', ...extra });

async function creerConstat(projectId, donnees = {}) {
  const d = await st.startNewDraft(projectId);
  d.donnees = { ...d.donnees, criticite: 'moyen', ...donnees };
  await st.saveDraft(d);
  return st.commitDraft(d.id);
}

describe('projets', () => {
  it('crée un projet avec les catégories de départ et mémorise le dernier auteur', async () => {
    const p = await nouveauProjet();
    expect(p.categories.length).toBeGreaterThan(5);
    expect(new Set(p.categories.map((c) => c.id)).size).toBe(p.categories.length);
    expect(await st.getSetting('dernierAuteur')).toBe('M. Dupont');
    const liste = await st.listProjects();
    expect(liste).toHaveLength(1);
    expect(liste[0].nbConstats).toBe(0);
  });

  it('refuse un projet sans nom', async () => {
    await expect(st.createProject({ nom: '  ' })).rejects.toThrow('obligatoire');
    expect(await st.listProjects()).toHaveLength(0);
  });

  it('un export ne compte pas comme une modification', async () => {
    const p = await nouveauProjet();
    await new Promise((r) => setTimeout(r, 5));
    await st.markExported(p.id, 'zip');
    const apres = await st.getProject(p.id);
    expect(apres.modifieLe).toBe(p.modifieLe);
    expect(apres.dernierExportZip).not.toBeNull();
  });

  it('une modification de constat met à jour la date de modification du projet', async () => {
    const p = await nouveauProjet();
    await new Promise((r) => setTimeout(r, 5));
    await creerConstat(p.id);
    expect((await st.getProject(p.id)).modifieLe > p.modifieLe).toBe(true);
  });

  it('la suppression du projet supprime tout', async () => {
    const p = await nouveauProjet();
    await creerConstat(p.id);
    await st.startNewDraft(p.id);
    await st.deleteProject(p.id);
    expect(await st.listProjects()).toHaveLength(0);
    expect(await st.listConstats(p.id)).toHaveLength(0);
    expect(await st.getDraft(p.id)).toBeNull();
  });
});

describe('catégories', () => {
  it('un renommage garde le lien avec les constats (même id)', async () => {
    const p = await nouveauProjet({ categories: ['Bruit', 'Chutes'] });
    const c = await creerConstat(p.id, { categorieId: p.categories[0].id });
    const cats = p.categories.map((k) => (k.id === c.categorieId ? { ...k, nom: 'Ambiance sonore' } : k));
    const p2 = await st.updateProject(p.id, { categories: cats });
    expect(p2.categories.find((k) => k.id === c.categorieId).nom).toBe('Ambiance sonore');
  });

  it('supprimer une catégorie utilisée sans réaffectation ne modifie rien', async () => {
    const p = await nouveauProjet({ categories: ['Bruit', 'Chutes'] });
    await creerConstat(p.id, { categorieId: p.categories[0].id });
    await expect(st.updateProject(p.id, { nom: 'Autre nom', categories: [p.categories[1]] })).rejects.toThrow(
      'réaffectation',
    );
    const intact = await st.getProject(p.id);
    expect(intact.nom).toBe('Entrepôt');
    expect(intact.categories).toHaveLength(2);
  });

  it('réaffecte les constats vers la catégorie choisie', async () => {
    const p = await nouveauProjet({ categories: ['Bruit', 'Chutes'] });
    const [bruit, chutes] = p.categories;
    const c = await creerConstat(p.id, { categorieId: bruit.id });
    expect((await st.countConstatsByCategory(p.id))[bruit.id]).toBe(1);
    await st.updateProject(p.id, { categories: [chutes], reaffectations: { [bruit.id]: chutes.id } });
    expect((await st.getConstat(c.id)).categorieId).toBe(chutes.id);
  });

  it('refuse deux catégories de même nom', async () => {
    await expect(nouveauProjet({ categories: ['Bruit', 'bruit'] })).rejects.toThrow('existe déjà');
  });
});

describe('numérotation des constats', () => {
  it('numérote à partir de 1 et ne réattribue jamais un numéro supprimé', async () => {
    const p = await nouveauProjet();
    const c1 = await creerConstat(p.id);
    const c2 = await creerConstat(p.id);
    expect([c1.numero, c2.numero]).toEqual([1, 2]);
    await st.deleteConstat(c2.id);
    const c3 = await creerConstat(p.id);
    expect(c3.numero).toBe(3);
    expect((await st.getConstat(c1.id)).numero).toBe(1);
  });

  it("un brouillon abandonné rend son numéro s'il était le dernier", async () => {
    const p = await nouveauProjet();
    await creerConstat(p.id);
    const d = await st.startNewDraft(p.id);
    expect(d.numero).toBe(2);
    await st.discardDraft(d.id);
    expect((await st.getProject(p.id)).compteurConstats).toBe(1);
    expect((await creerConstat(p.id)).numero).toBe(2);
  });
});

describe('brouillons', () => {
  it('un seul brouillon par projet', async () => {
    const p = await nouveauProjet();
    await st.startNewDraft(p.id);
    await expect(st.startNewDraft(p.id)).rejects.toThrow('déjà en cours');
  });

  it('la criticité est obligatoire à la validation', async () => {
    const p = await nouveauProjet();
    const d = await st.startNewDraft(p.id);
    await expect(st.commitDraft(d.id)).rejects.toThrow('criticité');
    expect(await st.getDraft(p.id)).not.toBeNull();
  });

  it('le constat existant reste intact tant que la modification n’est pas validée', async () => {
    const p = await nouveauProjet();
    const c = await creerConstat(p.id, { description: 'Original' });
    const d = await st.startEditDraft(c.id);
    d.donnees.description = 'Modifié';
    await st.saveDraft(d);
    expect((await st.getConstat(c.id)).description).toBe('Original');
    // réouverture : le brouillon est retrouvé
    st.close();
    await st.init({ name: 'test-' + (n - 1) });
    const repris = await st.getDraft(p.id);
    expect(repris.donnees.description).toBe('Modifié');
    expect(st.draftHasChanges(repris, c)).toBe(true);
    await st.commitDraft(repris.id);
    const apres = await st.getConstat(c.id);
    expect(apres.description).toBe('Modifié');
    expect(apres.numero).toBe(c.numero);
    expect(apres.creeLe).toBe(c.creeLe);
  });

  it('abandonner une modification laisse le constat tel quel', async () => {
    const p = await nouveauProjet();
    const c = await creerConstat(p.id, { description: 'Original' });
    const d = await st.startEditDraft(c.id);
    d.donnees.description = 'Modifié';
    await st.saveDraft(d);
    await st.discardDraft(d.id);
    expect((await st.getConstat(c.id)).description).toBe('Original');
    expect((await st.getProject(p.id)).compteurConstats).toBe(1);
  });
});

describe('migrations', () => {
  it('crée la base v1 avec toutes les tables', async () => {
    st.close();
    await st.init({ name: 'mig-a' });
    st.close();
    const db = await openDB('mig-a');
    expect(db.version).toBe(MIGRATIONS.length);
    expect([...db.objectStoreNames].sort()).toEqual(
      ['constats', 'drafts', 'media', 'photos', 'plans', 'projects', 'settings'].sort(),
    );
    db.close();
  });

  it('une migration future conserve les données existantes', async () => {
    st.close();
    await st.init({ name: 'mig-b' });
    const p = await nouveauProjet();
    await creerConstat(p.id, { description: 'À garder' });
    st.close();

    // Simule une version 2 qui ajoute un champ à chaque constat
    const v2 = async (db, tx) => {
      let curseur = await tx.objectStore('constats').openCursor();
      while (curseur) {
        await curseur.update({ ...curseur.value, champV2: 'ok' });
        curseur = await curseur.continue();
      }
    };
    await st.init({ name: 'mig-b', migrations: [...MIGRATIONS, v2] });
    const [c] = await st.listConstats(p.id);
    expect(c.description).toBe('À garder');
    expect(c.champV2).toBe('ok');
    expect((await st.getProject(p.id)).nom).toBe('Entrepôt');
  });
});

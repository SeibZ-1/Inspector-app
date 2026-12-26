import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as st from '../src/storage/storageService.js';
import { construireZip, lireZip } from '../src/services/sauvegarde.js';
import { preparerDonneesRapport, NON_LOCALISE } from '../src/services/rapport/donnees.js';

let n = 0;
beforeEach(async () => {
  st.close();
  await st.init({ name: 'plans-' + n++ });
});
afterEach(() => st.close());

const imagePlan = (nom, txt = 'PNG') => ({
  nom,
  blob: new Blob([txt], { type: 'image/png' }),
  type: 'image/png',
  largeur: 8000,
  hauteur: 5000,
  miniature: new Blob(['mini'], { type: 'image/jpeg' }),
});

async function constatSur(p, position, criticite = 'moyen') {
  const d = await st.startNewDraft(p.id);
  await st.saveDraft({ ...d, donnees: { ...d.donnees, criticite, position } });
  return st.commitDraft(d.id);
}

describe('plans', () => {
  it('ajout, ordre, renommage ; image d’origine conservée telle quelle', async () => {
    const p = await st.createProject({ nom: 'P' });
    const a = await st.addPlan(p.id, imagePlan('Niveau -1', 'ORIGINAL-8000px'));
    const b = await st.addPlan(p.id, imagePlan('Niveau -2'));
    expect((await st.listPlans(p.id)).map((x) => x.nom)).toEqual(['Niveau -1', 'Niveau -2']);
    expect(await (await st.getPlanBlob(a.id)).text()).toBe('ORIGINAL-8000px');
    expect(await (await st.getPlanThumbnailBlob(a.id)).text()).toBe('mini');
    await st.reorderPlans(p.id, [b.id, a.id]);
    expect((await st.listPlans(p.id)).map((x) => x.nom)).toEqual(['Niveau -2', 'Niveau -1']);
    await st.renamePlan(a.id, '  Rez  ');
    expect((await st.getPlan(a.id)).nom).toBe('Rez');
    await expect(st.renamePlan(a.id, ' ')).rejects.toThrow('obligatoire');
    await expect(st.reorderPlans(p.id, [a.id])).rejects.toThrow('a changé');
  });

  it('position enregistrée avec le constat ; remplacement d’image : positions conservées', async () => {
    const p = await st.createProject({ nom: 'P' });
    const pl = await st.addPlan(p.id, imagePlan('N-1'));
    const c = await constatSur(p, { planId: pl.id, x: 0.25, y: 0.75 });
    expect((await st.getConstat(c.id)).position).toEqual({ planId: pl.id, x: 0.25, y: 0.75 });
    await st.replacePlanImage(pl.id, { ...imagePlan('', 'NOUVEAU'), largeur: 100, hauteur: 50 });
    expect(await (await st.getPlanBlob(pl.id)).text()).toBe('NOUVEAU');
    expect((await st.getPlan(pl.id)).largeur).toBe(100);
    expect((await st.getConstat(c.id)).position.x).toBe(0.25);
    expect(await st.countPhotos(p.id)).toBe(0);
  });

  it('suppression d’un plan : constats et brouillon conservés, sans position', async () => {
    const p = await st.createProject({ nom: 'P' });
    const pl = await st.addPlan(p.id, imagePlan('N-1'));
    const c1 = await constatSur(p, { planId: pl.id, x: 0.1, y: 0.1 });
    const c2 = await constatSur(p, null);
    const d = await st.startNewDraft(p.id);
    await st.saveDraft({ ...d, donnees: { ...d.donnees, position: { planId: pl.id, x: 0.5, y: 0.5 } } });
    expect(await st.constatsOnPlan(pl.id)).toEqual({ constats: [c1.numero], brouillon: true });
    await st.deletePlan(pl.id);
    expect(await st.listPlans(p.id)).toEqual([]);
    expect((await st.getConstat(c1.id)).position).toBeNull();
    expect(await st.getConstat(c2.id)).toBeTruthy();
    expect((await st.getDraft(p.id)).donnees.position).toBeNull();
    expect(await st.getPlanBlob(pl.id)).toBeNull();
  });

  it('un brouillon dont le plan a disparu est validé sans position', async () => {
    const p = await st.createProject({ nom: 'P' });
    const d = await st.startNewDraft(p.id);
    await st.saveDraft({
      ...d,
      donnees: { ...d.donnees, criticite: 'faible', position: { planId: 'inexistant', x: 0.5, y: 0.5 } },
    });
    expect((await st.commitDraft(d.id)).position).toBeNull();
  });

  it('suppression du projet : plans supprimés', async () => {
    const p = await st.createProject({ nom: 'P' });
    const pl = await st.addPlan(p.id, imagePlan('N-1'));
    await st.deleteProject(p.id);
    expect(await st.getPlan(pl.id)).toBeUndefined();
  });

  it('export .zip puis import : plans, ordre et positions conservés', async () => {
    const p = await st.createProject({ nom: 'P' });
    const a = await st.addPlan(p.id, imagePlan('A', 'IMG-A'));
    const b = await st.addPlan(p.id, imagePlan('B', 'IMG-B'));
    await st.reorderPlans(p.id, [b.id, a.id]);
    await constatSur(p, { planId: a.id, x: 0.3, y: 0.6 });
    const zip = await construireZip(await st.extractProject(p.id), { appVersion: 'test' });
    const lu = await lireZip(new Uint8Array(await zip.arrayBuffer()), {
      verifierImage: async () => ({ largeur: 1, hauteur: 1 }),
      creerMiniature: async () => new Blob(['m'], { type: 'image/jpeg' }),
    });
    const copie = await st.importProject(lu);
    const plans = await st.listPlans(copie.id);
    expect(plans.map((x) => x.nom)).toEqual(['B', 'A']);
    expect(plans.every((x) => x.id !== a.id && x.id !== b.id)).toBe(true);
    expect(await (await st.getPlanBlob(plans[1].id)).text()).toBe('IMG-A');
    expect(await st.getPlanThumbnailBlob(plans[1].id)).toBeTruthy();
    const [c] = await st.listConstats(copie.id);
    expect(c.position).toEqual({ planId: plans[1].id, x: 0.3, y: 0.6 });
  });
});

describe('rapport avec plans', () => {
  it('plans dans l’ordre et nom du plan dans chaque constat', () => {
    const img = { donnees: new ArrayBuffer(4), type: 'image/png', largeur: 2400, hauteur: 1500 };
    const d = preparerDonneesRapport({
      projet: { nom: 'P', categories: [] },
      constats: [
        { id: 'a', numero: 1, criticite: 'critique', position: { planId: 'p1', x: 0.5, y: 0.5 }, photoIds: [] },
        { id: 'b', numero: 2, criticite: 'faible', position: null, photoIds: [] },
      ],
      plans: [
        { id: 'p1', nom: 'Niveau -1', image: img },
        { id: 'p2', nom: 'Niveau -2', image: { ...img, largeur: 1000, hauteur: 2000 } },
      ],
    });
    expect(d.aPlans).toBe(true);
    expect(d.plans.map((p) => p.nomPlan)).toEqual(['Niveau -1', 'Niveau -2']);
    expect(d.plans[0].imagePlan).toMatchObject({ width: 600, height: 375 });
    expect(d.plans[1].imagePlan).toMatchObject({ width: 400, height: 800 });
    expect(d.constats.map((c) => c.planConstat)).toEqual(['Niveau -1', NON_LOCALISE]);
  });
});

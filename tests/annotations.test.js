import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as st from '../src/storage/storageService.js';
import { normaliserAnnotations, memesAnnotations } from '../src/domain/annotations.js';
import { construireZip, lireZip } from '../src/services/sauvegarde.js';

let n = 0;
beforeEach(async () => {
  st.close();
  await st.init({ name: 'annot-' + n++ });
});
afterEach(() => st.close());

const image = (txt) => ({
  blob: new Blob([txt], { type: 'image/jpeg' }),
  largeur: 1600,
  hauteur: 1200,
  miniature: new Blob(['mini-' + txt], { type: 'image/jpeg' }),
});
const ELLIPSE = { type: 'ellipse', couleur: 'rouge', x1: 0.1, y1: 0.1, x2: 0.4, y2: 0.3 };
const FLECHE = { type: 'fleche', couleur: 'jaune', x1: 0.5, y1: 0.5, x2: 0.9, y2: 0.2 };

async function constatAvecPhoto() {
  const p = await st.createProject({ nom: 'P' });
  const d = await st.startNewDraft(p.id);
  const { photo, draft } = await st.addPhotoToDraft(d.id, image('ORIGINALE'));
  await st.saveDraft({ ...draft, donnees: { ...draft.donnees, criticite: 'moyen' } });
  const c = await st.commitDraft(d.id);
  return { p, c, photo };
}

describe('calque d’annotations', () => {
  it('normalisation : formes inconnues, couleurs inconnues et coordonnées hors limites', () => {
    expect(
      normaliserAnnotations([
        ELLIPSE,
        { ...FLECHE, x2: 1.7 },
        {
          type: 'trait',
          couleur: 'bleu',
          points: [
            [0.1, 0.1],
            [0.2, 0.25],
            ['x', 1],
          ],
        },
        { type: 'trait', couleur: 'vert', points: [[0.1, 0.1]] },
        { type: 'rectangle', couleur: 'rouge', x1: 0, y1: 0, x2: 1, y2: 1 },
        { ...ELLIPSE, couleur: 'violet' },
        null,
      ]),
    ).toEqual([
      ELLIPSE,
      { ...FLECHE, x2: 1 },
      {
        type: 'trait',
        couleur: 'bleu',
        points: [
          [0.1, 0.1],
          [0.2, 0.25],
        ],
      },
    ]);
    expect(normaliserAnnotations('n’importe quoi')).toEqual([]);
    expect(memesAnnotations([ELLIPSE], [{ ...ELLIPSE }])).toBe(true);
  });

  it('modifiées dans le brouillon, appliquées seulement à la validation ; originale intacte', async () => {
    const { p, c, photo } = await constatAvecPhoto();
    const d = await st.startEditDraft(c.id);
    expect(st.draftHasChanges(d, c)).toBe(false);
    const modifie = { ...d, donnees: { ...d.donnees, annotations: { [photo.id]: [ELLIPSE, FLECHE] } } };
    await st.saveDraft(modifie);
    expect(st.draftHasChanges(modifie, c)).toBe(true);
    expect((await st.getPhotos([photo.id]))[0].annotations).toEqual([]);
    await st.commitDraft(d.id);
    expect((await st.getPhotos([photo.id]))[0].annotations).toEqual([ELLIPSE, FLECHE]);
    expect(await (await st.getPhotoBlob(photo.id)).text()).toBe('ORIGINALE');

    // Annuler les modifications : le calque enregistré ne bouge pas
    const d2 = await st.startEditDraft(c.id);
    await st.saveDraft({ ...d2, donnees: { ...d2.donnees, annotations: { [photo.id]: [] } } });
    await st.discardDraft(d2.id);
    expect((await st.getPhotos([photo.id]))[0].annotations).toEqual([ELLIPSE, FLECHE]);
    expect(p).toBeTruthy();
  });

  it('brouillon d’une version précédente (sans champ annotations) : validé normalement', async () => {
    const { c } = await constatAvecPhoto();
    const d = await st.startEditDraft(c.id);
    const { annotations, ...ancien } = d.donnees;
    await st.saveDraft({ ...d, donnees: { ...ancien, description: 'modifiée' } });
    expect((await st.commitDraft(d.id)).description).toBe('modifiée');
  });

  it('inclus dans le .zip et restitués à l’import', async () => {
    const { p, c, photo } = await constatAvecPhoto();
    const d = await st.startEditDraft(c.id);
    await st.saveDraft({ ...d, donnees: { ...d.donnees, annotations: { [photo.id]: [FLECHE] } } });
    await st.commitDraft(d.id);
    const zip = await construireZip(await st.extractProject(p.id), { appVersion: 't' });
    const lu = await lireZip(new Uint8Array(await zip.arrayBuffer()), {
      verifierImage: async () => ({ largeur: 1, hauteur: 1 }),
      creerMiniature: async () => new Blob(['m'], { type: 'image/jpeg' }),
    });
    const copie = await st.importProject(lu);
    const [cc] = await st.listConstats(copie.id);
    expect((await st.getPhotos(cc.photoIds))[0].annotations).toEqual([FLECHE]);
  });
});

describe('masquage', () => {
  it('remplace définitivement l’image et la miniature ; le .zip ne contient que la version masquée', async () => {
    const { p, c, photo } = await constatAvecPhoto();
    await st.markExported(p.id, 'zip');
    await new Promise((r) => setTimeout(r, 5));
    const avant = await st.getProject(p.id);
    expect(st.purgeAutorisee(avant)).toBe(true);
    await st.maskPhoto(photo.id, {
      blob: new Blob(['MASQUEE'], { type: 'image/jpeg' }),
      miniature: new Blob(['mini-masquee'], { type: 'image/jpeg' }),
    });
    expect(await (await st.getPhotoBlob(photo.id)).text()).toBe('MASQUEE');
    expect(await (await st.getThumbnailBlob(photo.id)).text()).toBe('mini-masquee');
    expect((await st.getPhotos([photo.id]))[0].masquee).toBe(true);
    // le projet est modifié : un nouvel export est nécessaire avant une purge
    expect(st.purgeAutorisee(await st.getProject(p.id))).toBe(false);

    const ex = await st.extractProject(p.id);
    const textes = await Promise.all(ex.medias.map((m) => m.blob.text()));
    expect(textes).toContain('MASQUEE');
    expect(textes.some((t) => t.includes('ORIGINALE'))).toBe(false);
    expect(c).toBeTruthy();
  });

  it('photo de brouillon : masquage immédiat, conservé à la validation', async () => {
    const p = await st.createProject({ nom: 'P' });
    const d = await st.startNewDraft(p.id);
    const { photo, draft } = await st.addPhotoToDraft(d.id, image('BRUT'));
    await st.maskPhoto(photo.id, { blob: new Blob(['NOIR']), miniature: new Blob(['n']) });
    await st.saveDraft({ ...draft, donnees: { ...draft.donnees, criticite: 'faible' } });
    const c = await st.commitDraft(d.id);
    expect(await (await st.getPhotoBlob(c.photoIds[0])).text()).toBe('NOIR');
  });

  it('photo introuvable', async () => {
    await expect(st.maskPhoto('x', { blob: new Blob([]), miniature: new Blob([]) })).rejects.toThrow("n'existe plus");
  });
});

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import JSZip from 'jszip';
import { preparerDonneesRapport, ajuster, NON_LOCALISE } from '../src/services/rapport/donnees.js';
import { verifierModele, verifierTexte } from '../src/services/rapport/balises.js';
import { remplirModele, nomFichierRapport, ModeleError } from '../src/services/rapport/remplissage.js';

const MODELE = readFileSync(new URL('../public/modele-rapport-de-visite.docx', import.meta.url));
// Petite image JPEG valide (1x1) pour les tests
const JPEG = Uint8Array.from(
  atob(
    '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=',
  ),
  (c) => c.charCodeAt(0),
).buffer;

const projet = {
  nom: 'Parking : niveau -1',
  localisation: 'Mons',
  dateVisite: '2027-01-15',
  auteur: 'M. Dupont',
  participants: 'A\nB',
  description: 'Contexte',
  categories: [
    { id: 'k1', nom: 'Électricité' },
    { id: 'k2', nom: 'Bruit' },
  ],
};
const constat = (numero, criticite, extra = {}) => ({
  id: 'c' + numero,
  numero,
  criticite,
  statut: 'a_traiter',
  categorieId: 'k1',
  description: 'Desc ' + numero,
  sousLocalisation: '',
  creeLe: new Date(2027, 0, 15, 9, numero).toISOString(),
  photoIds: [],
  position: null,
  ...extra,
});
const photo = { donnees: JPEG, type: 'image/jpeg', largeur: 1600, hauteur: 1200 };

async function texte(docx) {
  const z = await JSZip.loadAsync(docx);
  const lire = async (n) =>
    [...(await z.file(n).async('string')).matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g)].map((m) => m[1]).join('');
  return {
    corps: await lire('word/document.xml'),
    entete: await lire('word/header1.xml'),
    xml: await z.file('word/document.xml').async('string'),
  };
}

describe('préparation des données', () => {
  it('synthèse, tri et photos par deux', () => {
    const photos = new Map([
      ['p1', photo],
      ['p2', photo],
      ['p3', photo],
    ]);
    const d = preparerDonneesRapport({
      projet,
      constats: [
        constat(1, 'faible', { photoIds: ['p1', 'p2', 'p3'], sousLocalisation: ' Quai ' }),
        constat(4, 'critique'),
        constat(2, 'critique', { categorieId: null }),
      ],
      tri: 'criticite',
      photos,
      maintenant: new Date(2027, 0, 15, 14, 30),
    });
    expect(d.dateRapport).toBe('15/01/2027 14:30');
    expect(d.dateVisite).toBe('15/01/2027');
    expect([d.nbConstats, d.nbCritique, d.nbEleve, d.nbMoyen, d.nbFaible]).toEqual([3, 2, 0, 0, 1]);
    expect(d.aConstats && !d.aucunConstat && !d.aPlans).toBe(true);
    expect(d.constats.map((c) => c.numero)).toEqual([2, 4, 1]);
    const c1 = d.constats[2];
    expect(c1.sousLocalisation).toBe('Quai');
    expect(c1.aSousLocalisation).toBe(true);
    expect(c1.planConstat).toBe(NON_LOCALISE);
    expect(c1.lignesPhotos).toHaveLength(2);
    expect(c1.lignesPhotos[0].legendeDroite).toBe('Photo 1.2');
    expect(c1.lignesPhotos[1].legendeGauche).toBe('Photo 1.3');
    expect(c1.lignesPhotos[1].photoDroite).toBeNull();
    expect(c1.lignesPhotos[1].legendeDroite).toBe('');
    expect(c1.lignesPhotos[0].photoGauche).toMatchObject({ _type: 'image', width: 300, height: 225 });
    expect(d.constats[0].categorie).toBe('Sans catégorie');
    expect(d.constats[0].aPhotos).toBe(false);
  });

  it('dimensions : proportions conservées dans la boîte', () => {
    expect(ajuster(1200, 1600, { largeur: 300, hauteur: 300 })).toEqual({ width: 225, height: 300 });
    expect(ajuster(4000, 1000, { largeur: 600, hauteur: 800 })).toEqual({ width: 600, height: 150 });
  });

  it('aucun constat', () => {
    const d = preparerDonneesRapport({ projet, constats: [] });
    expect(d.aConstats).toBe(false);
    expect(d.aucunConstat).toBe(true);
  });

  it('nom de fichier sans caractères interdits', () => {
    expect(nomFichierRapport(projet)).toBe('Rapport de visite - Parking niveau -1 - 2027-01-15.docx');
  });
});

describe('remplissage du modèle fourni', () => {
  it('le modèle fourni ne contient aucune erreur de balise', async () => {
    expect(await verifierModele(MODELE)).toEqual([]);
  });

  it('produit un document complet, sans balise restante', async () => {
    const d = preparerDonneesRapport({
      projet,
      constats: [
        constat(1, 'critique', { photoIds: ['p1', 'p2', 'p3'], sousLocalisation: 'Local' }),
        constat(3, 'moyen'),
      ],
      photos: new Map([
        ['p1', photo],
        ['p2', photo],
        ['p3', photo],
      ]),
      maintenant: new Date(2027, 0, 15, 14, 30),
    });
    const t = await texte(await remplirModele(new Uint8Array(MODELE), d));
    expect(t.corps).not.toMatch(/\{[^}]*\}/);
    expect(t.entete).toBe('Rapport de visite – Parking : niveau -1');
    expect(t.corps).toContain('Constat n° 1 – Local');
    expect(t.corps).toContain('Constat n° 3');
    expect(t.corps).not.toContain('Constat n° 3 –');
    expect(t.corps).toContain('Photo 1.3');
    expect(t.corps).toContain('Nombre total de constats : 2');
    expect(t.corps).not.toContain('Aucun constat');
    expect(t.corps).not.toContain('Plans et localisation');
    expect((t.xml.match(/<w:drawing>/g) || []).length).toBe(3);
  });

  it('sans constat : message « Aucun constat »', async () => {
    const t = await texte(
      await remplirModele(new Uint8Array(MODELE), preparerDonneesRapport({ projet, constats: [] })),
    );
    expect(t.corps).toContain('Aucun constat n’a été enregistré');
    expect(t.corps).not.toContain('Fiches de constats');
  });
});

describe('vérification des balises', () => {
  it('balise inconnue avec suggestion', () => {
    expect(verifierTexte('{nomProjt}')).toEqual([
      'Balise inconnue : {nomProjt} (corps du document). Vouliez-vous dire {nomProjet} ?',
    ]);
  });
  it('balise de boucle hors de sa boucle', () => {
    expect(verifierTexte('{numero}')[0]).toContain('en dehors de sa boucle');
    expect(verifierTexte('{#constats}{numero}{/constats}')).toEqual([]);
  });
  it('balise non fermée ou mal fermée', () => {
    expect(verifierTexte('{#aConstats} texte')[0]).toContain('n’est pas fermée');
    expect(verifierTexte('texte {/aPlans}')[0]).toContain('n’a pas de balise d’ouverture');
    expect(verifierTexte('{#constats}{#aPhotos}{/constats}')[0]).toContain('doit être fermée par {/aPhotos}');
  });
  it('accolade isolée', () => {
    expect(verifierTexte('Projet {nomProjet')[0]).toContain('isolée');
  });
  it('liste utilisée comme simple champ', () => {
    expect(verifierTexte('{constats}')[0]).toContain('est une liste');
  });

  it('un modèle modifié avec une faute est refusé avec un message clair', async () => {
    const z = await JSZip.loadAsync(MODELE);
    const xml = (await z.file('word/document.xml').async('string')).replace('{localisation}', '{localisaton}');
    z.file('word/document.xml', xml);
    const abime = await z.generateAsync({ type: 'uint8array' });
    await expect(remplirModele(abime, preparerDonneesRapport({ projet, constats: [] }))).rejects.toThrow(
      'Vouliez-vous dire {localisation}',
    );
    await expect(remplirModele(abime, {})).rejects.toBeInstanceOf(ModeleError);
  });

  it('fichier qui n’est pas un .docx', async () => {
    expect(await verifierModele(new Uint8Array([1, 2, 3]))).toEqual([
      'Ce fichier n’est pas un document Word (.docx) valide.',
    ]);
  });
});

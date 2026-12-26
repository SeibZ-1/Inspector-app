// Balises reconnues par le modèle Word et vérification d'un modèle avant remplissage.
//
// Pour ajouter une balise : l'ajouter ici ET dans donnees.js (préparation des données).
import JSZip from 'jszip';

/**
 * Structure des données envoyées au modèle.
 * champs : valeurs à afficher ; conditions : vrai/faux ({#x}…{/x}) ; boucles : listes.
 */
export const STRUCTURE = {
  champs: [
    'nomProjet',
    'localisation',
    'dateVisite',
    'auteur',
    'participants',
    'description',
    'dateRapport',
    'nbConstats',
    'nbCritique',
    'nbEleve',
    'nbMoyen',
    'nbFaible',
  ],
  conditions: ['aConstats', 'aucunConstat', 'aPlans'],
  boucles: {
    plans: { champs: ['nomPlan', 'imagePlan'], conditions: [], boucles: {} },
    constats: {
      champs: ['numero', 'sousLocalisation', 'categorie', 'statut', 'dateConstat', 'planConstat', 'descriptionConstat'],
      conditions: ['aSousLocalisation', 'estCritique', 'estEleve', 'estMoyen', 'estFaible', 'aPhotos'],
      boucles: {
        lignesPhotos: {
          champs: ['photoGauche', 'legendeGauche', 'photoDroite', 'legendeDroite'],
          conditions: [],
          boucles: {},
        },
      },
    },
  },
};

/** Liste lisible des balises, pour l'écran Paramètres. */
export function listeBalises() {
  const lignes = [];
  const parcourir = (noeud, niveau) => {
    lignes.push({ niveau, champs: noeud.champs, conditions: noeud.conditions });
    for (const [nom, enfant] of Object.entries(noeud.boucles)) {
      lignes.push({ niveau, boucle: nom });
      parcourir(enfant, nom);
    }
  };
  parcourir(STRUCTURE, 'Projet');
  return lignes;
}

const PARTIES = [
  [/^word\/document\.xml$/, 'corps du document'],
  [/^word\/header\d*\.xml$/, 'en-tête'],
  [/^word\/footer\d*\.xml$/, 'pied de page'],
];

const decoderXml = (t) =>
  t
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
    .replace(/&amp;/g, '&');

/** Texte d'une partie Word, paragraphe par paragraphe (les balises peuvent être coupées en plusieurs morceaux). */
function texteXml(xml) {
  return xml
    .split(/<\/w:p>/)
    .map((p) => [...p.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g)].map((m) => decoderXml(m[1])).join(''))
    .join('\n');
}

/** Distance d'édition, pour proposer « Vouliez-vous dire … ? ». */
function distance(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}

function tousLesNoms(noeud, acc = []) {
  acc.push(...noeud.champs, ...noeud.conditions, ...Object.keys(noeud.boucles));
  for (const e of Object.values(noeud.boucles)) tousLesNoms(e, acc);
  return acc;
}
const NOMS = [...new Set(tousLesNoms(STRUCTURE))];

function suggestion(nom) {
  let meilleur = null;
  let dMin = Infinity;
  for (const n of NOMS) {
    const d = distance(nom.toLowerCase(), n.toLowerCase());
    if (d < dMin) {
      dMin = d;
      meilleur = n;
    }
  }
  return dMin <= Math.max(2, Math.floor(nom.length / 4)) ? meilleur : null;
}

/**
 * Vérifie une partie du modèle : balises inconnues, mal placées, mal fermées.
 * @returns {string[]} messages d'erreur en français
 */
export function verifierTexte(texte, partie = 'corps du document') {
  const erreurs = [];
  const pile = []; // [{ nom, noeud }]
  const chaine = () => [STRUCTURE, ...pile.map((p) => p.noeud)].reverse(); // portée actuelle d'abord
  const trouver = (nom) => {
    for (const n of chaine()) {
      if (n.boucles[nom]) return { type: 'boucle', noeud: n.boucles[nom] };
      if (n.champs.includes(nom)) return { type: 'champ' };
      if (n.conditions.includes(nom)) return { type: 'condition' };
    }
    return null;
  };
  const ici = ` (${partie})`;
  const inconnue = (brut, nom) => {
    if (NOMS.includes(nom)) return `La balise ${brut} est placée en dehors de sa boucle${ici}.`;
    const s = suggestion(nom);
    return `Balise inconnue : ${brut}${ici}.` + (s ? ` Vouliez-vous dire {${s}} ?` : '');
  };

  const regex = /\{([^{}]*)\}/g;
  let m;
  while ((m = regex.exec(texte))) {
    const brut = m[0];
    const interieur = m[1].replace(/\[.*\]\s*$/, '').trim(); // options éventuelles {x [..]}
    const prefixe = interieur[0] === '#' || interieur[0] === '/' ? interieur[0] : '';
    const nom = interieur.slice(prefixe.length).trim();
    if (!nom) {
      erreurs.push(`Balise vide ${brut}${ici}.`);
      continue;
    }
    if (prefixe === '/') {
      const haut = pile[pile.length - 1];
      if (!haut) erreurs.push(`La balise de fin {/${nom}} n’a pas de balise d’ouverture {#${nom}}${ici}.`);
      else if (haut.nom !== nom) {
        erreurs.push(`La balise {#${haut.nom}} doit être fermée par {/${haut.nom}} avant {/${nom}}${ici}.`);
        const i = pile.map((p) => p.nom).lastIndexOf(nom);
        if (i >= 0) pile.length = i; // on se resynchronise pour limiter les erreurs en cascade
      } else pile.pop();
      continue;
    }
    const t = trouver(nom);
    if (!t) {
      erreurs.push(inconnue(brut, nom));
      if (prefixe === '#') pile.push({ nom, noeud: chaine()[0] });
      continue;
    }
    if (prefixe === '#') {
      pile.push({ nom, noeud: t.type === 'boucle' ? t.noeud : chaine()[0] });
    } else if (t.type === 'boucle') {
      erreurs.push(`La balise {${nom}} est une liste : utilisez {#${nom}} … {/${nom}}${ici}.`);
    }
  }
  for (const p of pile.reverse()) erreurs.push(`La balise {#${p.nom}} n’est pas fermée : ajoutez {/${p.nom}}${ici}.`);

  // Accolades orphelines (une balise coupée, par exemple « {nomProjet » sans « } »)
  const reste = texte.replace(regex, '');
  const orpheline = reste.match(/[^\n]{0,20}[{}][^\n]{0,20}/);
  if (orpheline) erreurs.push(`Accolade « { » ou « } » isolée près de « ${orpheline[0].trim()} »${ici}.`);
  return erreurs;
}

/**
 * Vérifie un modèle .docx complet (corps, en-têtes, pieds de page).
 * @param {ArrayBuffer|Uint8Array|Blob} fichier
 * @returns {Promise<string[]>} liste d'erreurs (vide si le modèle est utilisable)
 */
export async function verifierModele(fichier) {
  let zip;
  try {
    zip = await JSZip.loadAsync(fichier);
  } catch {
    return ['Ce fichier n’est pas un document Word (.docx) valide.'];
  }
  if (!zip.file('word/document.xml')) return ['Ce fichier n’est pas un document Word (.docx) valide.'];
  const erreurs = [];
  const noms = Object.keys(zip.files).sort((a, b) =>
    a === 'word/document.xml' ? -1 : b === 'word/document.xml' ? 1 : a.localeCompare(b),
  );
  for (const nom of noms) {
    const partie = PARTIES.find(([r]) => r.test(nom));
    if (!partie) continue;
    erreurs.push(...verifierTexte(texteXml(await zip.file(nom).async('string')), partie[1]));
  }
  return erreurs;
}

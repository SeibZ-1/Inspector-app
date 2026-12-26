import { afficherErreur } from './ui/dialog.js';

// Navigation par l'adresse (#/...). Compatible GitHub Pages : aucun rechargement serveur.

const routes = [];
let nettoyageCourant = null; // fonction fournie par l'écran affiché, appelée avant de le quitter
let conteneur = null;
let compteur = 0;

/** Déclare un écran : motif du type '/projet/:id'. */
export function route(motif, ecran) {
  const noms = [];
  const regex = new RegExp(
    '^' +
      motif.replace(/:(\w+)/g, (_, n) => {
        noms.push(n);
        return '([^/]+)';
      }) +
      '$',
  );
  routes.push({ regex, noms, ecran });
}

/** Va vers une adresse. remplacer=true : n'ajoute pas d'étape dans l'historique. */
export function aller(chemin, { remplacer = false } = {}) {
  const cible = '#' + chemin;
  if (location.hash === cible) return afficher();
  if (remplacer) {
    history.replaceState(null, '', cible);
    afficher();
  } else {
    location.hash = cible;
  }
}

export function cheminActuel() {
  return location.hash.slice(1) || '/';
}

async function afficher() {
  const numero = ++compteur;
  if (nettoyageCourant) {
    const n = nettoyageCourant;
    nettoyageCourant = null;
    try {
      await n(); // ex. : enregistrement final du brouillon
    } catch (e) {
      console.error(e);
    }
  }
  if (numero !== compteur) return; // une autre navigation a eu lieu entre-temps
  const chemin = cheminActuel();
  for (const r of routes) {
    const m = chemin.match(r.regex);
    if (!m) continue;
    const params = Object.fromEntries(r.noms.map((n, i) => [n, decodeURIComponent(m[i + 1])]));
    conteneur.replaceChildren();
    window.scrollTo(0, 0);
    try {
      const n = await r.ecran(conteneur, params, () => numero !== compteur);
      if (numero === compteur) nettoyageCourant = typeof n === 'function' ? n : null;
      else if (typeof n === 'function') await n();
    } catch (e) {
      console.error(e);
      await afficherErreur(e);
      if (chemin !== '/') aller('/', { remplacer: true });
    }
    return;
  }
  aller('/', { remplacer: true });
}

export function demarrer(el) {
  conteneur = el;
  window.addEventListener('hashchange', afficher);
  afficher();
}

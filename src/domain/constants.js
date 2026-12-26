// Valeurs de référence de l'application (libellés, couleurs, listes de départ).

/** Criticités, de la plus critique à la plus faible (l'ordre sert au tri). */
export const CRITICITES = [
  { id: 'critique', label: 'Critique', couleur: '#C62828', texte: '#FFFFFF' },
  { id: 'eleve', label: 'Élevé', couleur: '#EF6C00', texte: '#000000' },
  { id: 'moyen', label: 'Moyen', couleur: '#FDD835', texte: '#000000' },
  { id: 'faible', label: 'Faible', couleur: '#2E7D32', texte: '#FFFFFF' },
];

export const STATUTS = [
  { id: 'a_traiter', label: 'À traiter' },
  { id: 'en_cours', label: 'En cours' },
  { id: 'cloture', label: 'Clôturé' },
];

export const STATUT_PAR_DEFAUT = 'a_traiter';

/** Liste de départ, copiée dans chaque nouveau projet puis modifiable. */
export const CATEGORIES_DE_DEPART = [
  'Chutes de plain-pied',
  'Chutes de hauteur',
  'Circulation et manutention',
  'Machines et équipements de travail',
  'Électricité',
  'Incendie et évacuation',
  'Produits dangereux',
  'Ergonomie',
  'Ambiances (bruit, éclairage, climat)',
  'Organisation et signalisation',
];

/** Délai après lequel un projet non modifié est signalé (2 mois). */
export const MOIS_AVANT_RAPPEL = 2;

export const TRIS = [
  { id: 'numero', label: 'Numéro' },
  { id: 'categorie', label: 'Catégorie' },
  { id: 'criticite', label: 'Criticité' },
];

export function criticite(id) {
  return CRITICITES.find((c) => c.id === id) || null;
}

export function statut(id) {
  return STATUTS.find((s) => s.id === id) || null;
}

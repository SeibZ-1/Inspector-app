// Écran 3 : page du projet, liste des constats.
import { storageService as st } from '../storage/storageService.js';
import { h, bouton, icone } from '../ui/dom.js';
import { page, bandeau } from '../ui/layout.js';
import { aller } from '../router.js';
import { dateCourte, dateHeure } from '../domain/format.js';
import { TRIS, criticite, statut } from '../domain/constants.js';
import { trierConstats } from '../domain/sort.js';
import { informer, afficherErreur } from '../ui/dialog.js';
import { ouvrirConstat } from './ouvrirConstat.js';
import { genererRapport } from './actionsRapport.js';

export async function ecranProjet(conteneur, { id }) {
  const projet = await st.getProject(id);
  if (!projet) {
    await informer('Projet introuvable', 'Ce projet n’existe plus sur cet appareil.');
    return aller('/', { remplacer: true });
  }
  const [constats, draft, plans] = await Promise.all([st.listConstats(id), st.getDraft(id), st.listPlans(id)]);
  let tri = await st.getSetting('triConstats', 'numero');

  const ouvrir = (cible) => ouvrirConstat(id, cible).catch((e) => afficherErreur(e));

  const contenu = page(conteneur, {
    titre: projet.nom,
    sousTitre: [projet.localisation, projet.dateVisite ? `Visite du ${dateCourte(projet.dateVisite)}` : '']
      .filter(Boolean)
      .join(' · '),
    retour: '/',
    barreBas: [
      bouton('Nouveau constat', () => ouvrir('nouveau'), { variante: 'primaire', icone: 'plus' }),
      bouton('Générer le rapport', () => genererRapport(id, tri).catch((e) => afficherErreur(e)), {
        icone: 'document',
      }),
    ],
  });

  contenu.append(
    h(
      'div',
      { class: 'ligne-boutons' },
      bouton('Éditer le projet', () => aller(`/projet/${id}/parametres`), { icone: 'crayon' }),
      bouton(`Plans (${plans.length})`, () => aller(`/projet/${id}/plans`), { icone: 'plan' }),
    ),
  );

  if (draft) {
    const type = draft.constatId ? `Modification du constat n° ${draft.numero}` : `Nouveau constat n° ${draft.numero}`;
    contenu.append(
      bandeau(
        'info',
        h('strong', {}, 'Brouillon en cours : '),
        `${type} (dernière saisie ${dateHeure(draft.majLe)}). `,
        bouton('Ouvrir', () => ouvrir(draft.constatId ?? 'nouveau'), { variante: 'discret' }),
      ),
    );
  }

  const liste = h('ul', { class: 'liste-cartes', 'aria-label': 'Constats' });
  const boutonsTri = TRIS.map((t) =>
    h(
      'button',
      {
        type: 'button',
        class: 'segment',
        'aria-pressed': String(t.id === tri),
        onclick: async () => {
          tri = t.id;
          boutonsTri.forEach((b, i) => b.setAttribute('aria-pressed', String(TRIS[i].id === tri)));
          rendre();
          await st.setSetting('triConstats', tri).catch(() => {});
        },
      },
      t.label,
    ),
  );

  // Miniatures : chargées une fois, libérées en quittant l'écran
  const miniatures = new Map();
  for (const c of constats) {
    const id = c.photoIds?.[0];
    if (id && !miniatures.has(id)) {
      const b = await st.getThumbnailBlob(id).catch(() => null);
      miniatures.set(id, b ? URL.createObjectURL(b) : null);
    }
  }

  const nomsPlans = new Map(plans.map((p) => [p.id, p.nom]));
  function rendre() {
    liste.replaceChildren(
      ...trierConstats(constats, tri, projet.categories).map((c) =>
        carteConstat(c, projet, ouvrir, miniatures.get(c.photoIds?.[0]) ?? null, nomsPlans),
      ),
    );
  }

  if (constats.length === 0) {
    contenu.append(
      h(
        'div',
        { class: 'vide' },
        h('p', {}, 'Aucun constat.'),
        h('p', {}, 'Touchez « Nouveau constat » pour en ajouter un.'),
      ),
    );
  } else {
    contenu.append(
      h(
        'div',
        { class: 'tri', role: 'group', 'aria-label': 'Trier les constats par' },
        h('span', { class: 'tri-libelle' }, `${constats.length} constat${constats.length > 1 ? 's' : ''} · Trier par`),
        h('div', { class: 'segments' }, boutonsTri),
      ),
      liste,
    );
    rendre();
  }

  return () => {
    for (const u of miniatures.values()) if (u) URL.revokeObjectURL(u);
  };
}

export function badgeCriticite(id) {
  const c = criticite(id);
  if (!c) return h('span', { class: 'badge badge-vide' }, 'Criticité ?');
  return h('span', { class: 'badge', style: { background: c.couleur, color: c.texte } }, c.label);
}

function carteConstat(c, projet, ouvrir, urlMiniature, nomsPlans) {
  const cat = projet.categories.find((k) => k.id === c.categorieId);
  const extrait = (c.description || '').trim();
  return h(
    'li',
    {},
    h(
      'button',
      { type: 'button', class: 'carte carte-constat', onclick: () => ouvrir(c.id) },
      h(
        'div',
        { class: 'miniature', 'aria-hidden': 'true' },
        urlMiniature ? h('img', { src: urlMiniature, alt: '' }) : h('span', {}, c.numero),
      ),
      h(
        'div',
        { class: 'carte-corps' },
        h(
          'div',
          { class: 'carte-entete' },
          h('span', { class: 'numero' }, `N° ${c.numero}`),
          badgeCriticite(c.criticite),
          h('span', { class: 'statut' }, statut(c.statut)?.label ?? ''),
        ),
        extrait ? h('p', { class: 'extrait' }, extrait) : h('p', { class: 'extrait vide-texte' }, 'Sans description'),
        h(
          'p',
          { class: 'carte-meta' },
          c.sousLocalisation ? h('span', {}, c.sousLocalisation) : null,
          h('span', {}, cat ? cat.nom : 'Sans catégorie'),
          h('span', {}, dateHeure(c.creeLe)),
          c.photoIds?.length ? h('span', {}, `${c.photoIds.length} photo${c.photoIds.length > 1 ? 's' : ''}`) : null,
          c.position ? h('span', {}, `Plan : ${nomsPlans.get(c.position.planId) ?? '?'}`) : null,
        ),
      ),
    ),
  );
}

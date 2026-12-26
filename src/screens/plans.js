// Écran « Plans du projet » : ajout, renommage, remplacement, ordre, suppression, consultation.
import { storageService as st, StorageQuotaError } from '../storage/storageService.js';
import { h, bouton, icone } from '../ui/dom.js';
import { page } from '../ui/layout.js';
import { aller } from '../router.js';
import { confirmer, dialogue, informer, afficherErreur, attente, toast } from '../ui/dialog.js';
import { choisirFichiers } from '../ui/fichiers.js';
import { preparerPlan } from '../services/images.js';
import { ouvrirPlan, pastillesDuPlan } from '../ui/planPleinEcran.js';
import { ouvrirConstat } from './ouvrirConstat.js';
import { taille } from '../domain/format.js';

/** Demande un nom de plan. Renvoie le nom, ou null si annulé. */
export async function demanderNomPlan(titre, valeur = '') {
  const input = h('input', { type: 'text', value: valeur, autocomplete: 'off', maxlength: 120 });
  const erreur = h('p', { class: 'erreur-champ', role: 'alert' });
  const r = await dialogue({
    titre,
    contenu: [h('label', { class: 'champ' }, 'Nom du plan (ex. : Niveau -1)', input), erreur],
    boutons: [
      { texte: 'Annuler', valeur: null },
      {
        texte: 'Enregistrer',
        variante: 'primaire',
        avant: () => {
          if (input.value.trim()) return true;
          erreur.textContent = 'Le nom du plan est obligatoire.';
          input.focus();
          return false;
        },
        valeur: () => input.value.trim(),
      },
    ],
  });
  return r || null;
}

/** Choisit une image et la prépare (fichier d'origine conservé). */
async function choisirImagePlan() {
  const [f] = await choisirFichiers({ accept: 'image/jpeg,image/png' });
  if (!f) return null;
  const att = attente('Lecture du plan…');
  try {
    return { fichier: f, image: await preparerPlan(f) };
  } finally {
    att.fermer();
  }
}

export async function ecranPlans(conteneur, { id }) {
  const projet = await st.getProject(id);
  if (!projet) return aller('/', { remplacer: true });

  const contenu = page(conteneur, {
    titre: 'Plans',
    sousTitre: projet.nom,
    retour: `/projet/${id}`,
    barreBas: [bouton('Ajouter un plan', ajouter, { variante: 'primaire', icone: 'plus' })],
  });
  const liste = h('ul', { class: 'liste-cartes', 'aria-label': 'Plans' });
  const urls = [];
  contenu.append(
    h(
      'p',
      { class: 'aide' },
      'Images JPG ou PNG, conservées dans leur résolution d’origine. Touchez un plan pour le voir avec les pastilles des constats.',
    ),
    liste,
  );

  async function rendre() {
    for (const u of urls.splice(0)) URL.revokeObjectURL(u);
    const [plans, constats] = await Promise.all([st.listPlans(id), st.listConstats(id)]);
    if (!plans.length) {
      liste.replaceChildren(
        h('li', { class: 'vide' }, h('p', {}, 'Aucun plan.'), h('p', {}, 'Touchez « Ajouter un plan ».')),
      );
      return;
    }
    const items = [];
    for (const [i, pl] of plans.entries()) {
      const mini = await st.getPlanThumbnailBlob(pl.id).catch(() => null);
      const url = mini ? URL.createObjectURL(mini) : '';
      if (url) urls.push(url);
      const nb = constats.filter((c) => c.position?.planId === pl.id).length;
      items.push(
        h(
          'li',
          { class: 'carte carte-plan' },
          h(
            'button',
            {
              type: 'button',
              class: 'plan-apercu',
              'aria-label': `Voir le plan ${pl.nom}`,
              onclick: () => voir(pl, constats),
            },
            url ? h('img', { src: url, alt: '' }) : icone('plan'),
          ),
          h(
            'div',
            { class: 'carte-corps' },
            h('p', { class: 'plan-nom' }, `${i + 1}. ${pl.nom}`),
            h(
              'p',
              { class: 'carte-meta' },
              h('span', {}, `${nb} constat${nb > 1 ? 's' : ''} placé${nb > 1 ? 's' : ''}`),
              h('span', {}, `${pl.largeur} × ${pl.hauteur} px`),
            ),
            h(
              'div',
              { class: 'plan-actions' },
              boutonIcone('haut', `Monter ${pl.nom}`, () => deplacer(plans, i, -1), i === 0),
              boutonIcone('bas', `Descendre ${pl.nom}`, () => deplacer(plans, i, 1), i === plans.length - 1),
              boutonIcone('crayon', `Renommer ${pl.nom}`, () => renommer(pl)),
              boutonIcone('galerie', `Remplacer l’image de ${pl.nom}`, () => remplacer(pl, nb)),
              boutonIcone('poubelle', `Supprimer ${pl.nom}`, () => supprimer(pl), false, true),
            ),
          ),
        ),
      );
    }
    liste.replaceChildren(...items);
  }

  const boutonIcone = (ic, libelle, onclick, disabled = false, danger = false) =>
    h(
      'button',
      {
        type: 'button',
        class: 'btn-icone' + (danger ? ' btn-icone-danger' : ''),
        'aria-label': libelle,
        title: libelle,
        disabled,
        onclick: () => onclick().catch((e) => afficherErreur(e)),
      },
      icone(ic),
    );

  async function ajouter() {
    try {
      const choix = await choisirImagePlan();
      if (!choix) return;
      const nom = await demanderNomPlan('Nouveau plan', choix.fichier.name.replace(/\.[^.]+$/, ''));
      if (!nom) return;
      await st.addPlan(id, { ...choix.image, nom });
      toast(`Plan « ${nom} » ajouté (${taille(choix.image.blob.size)})`);
      await rendre();
    } catch (e) {
      afficherErreur(e, e instanceof StorageQuotaError ? 'Espace insuffisant' : 'Plan non ajouté');
    }
  }

  async function renommer(pl) {
    const nom = await demanderNomPlan('Renommer le plan', pl.nom);
    if (!nom || nom === pl.nom) return;
    await st.renamePlan(pl.id, nom);
    await rendre();
  }

  async function remplacer(pl, nb) {
    if (
      nb &&
      !(await confirmer(
        'Remplacer l’image du plan ?',
        `Les ${nb} pastille${nb > 1 ? 's' : ''} garderont la même position relative (en % de la largeur et de la hauteur). Utilisez une image au même cadrage, sinon replacez les constats.`,
        { oui: 'Choisir la nouvelle image' },
      ))
    )
      return;
    const choix = await choisirImagePlan();
    if (!choix) return;
    await st.replacePlanImage(pl.id, choix.image);
    toast('Image du plan remplacée');
    await rendre();
  }

  async function deplacer(plans, i, sens) {
    const ids = plans.map((p) => p.id);
    [ids[i], ids[i + sens]] = [ids[i + sens], ids[i]];
    await st.reorderPlans(id, ids);
    await rendre();
  }

  async function supprimer(pl) {
    const { constats: nums, brouillon } = await st.constatsOnPlan(pl.id);
    const details = [
      nums.length
        ? `Les constats n° ${nums.join(', ')} ne seront plus localisés sur un plan (ils ne sont pas supprimés).`
        : 'Aucun constat n’est placé sur ce plan.',
      brouillon ? 'Le brouillon en cours perdra aussi sa position.' : '',
    ].filter(Boolean);
    if (
      !(await confirmer(
        `Supprimer le plan « ${pl.nom} » ?`,
        details.map((d) => h('p', {}, d)),
        { oui: 'Supprimer', danger: true },
      ))
    )
      return;
    await st.deletePlan(pl.id);
    toast('Plan supprimé');
    await rendre();
  }

  async function voir(pl, constats) {
    const blob = await st.getPlanBlob(pl.id);
    if (!blob) return informer('Plan introuvable', 'Ce plan n’existe plus.');
    const r = await ouvrirPlan({ plan: pl, blob, pastilles: pastillesDuPlan(constats, pl.id) });
    if (r?.ouvrir) ouvrirConstat(id, r.ouvrir).catch((e) => afficherErreur(e));
  }

  await rendre();
  return () => {
    for (const u of urls) URL.revokeObjectURL(u);
  };
}

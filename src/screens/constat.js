// Écran 4 : formulaire de constat, avec enregistrement automatique du brouillon.
//
// Principe :
// - chaque modification est copiée dans un BROUILLON enregistré automatiquement
//   (0,4 s après la dernière frappe, et immédiatement si la page passe en arrière-plan) ;
// - le constat réel n'est créé ou modifié qu'au clic sur « Enregistrer le constat ».
import { storageService as st, StorageQuotaError } from '../storage/storageService.js';
import { h, bouton, champ } from '../ui/dom.js';
import { page, bandeau } from '../ui/layout.js';
import { aller } from '../router.js';
import { dateHeure } from '../domain/format.js';
import { CRITICITES, STATUTS } from '../domain/constants.js';
import { confirmer, informer, afficherErreur, toast } from '../ui/dialog.js';
import { setSaisieEnCours, brouillonsDeSession } from '../ui/etat.js';
import { demanderBrouillon } from './ouvrirConstat.js';

const DELAI_ENREGISTREMENT = 400; // ms

export async function ecranConstat(conteneur, { id: projectId, cid }, estObsolete) {
  const versProjet = () => aller(`/projet/${projectId}`, { remplacer: true });
  const projet = await st.getProject(projectId);
  if (!projet) {
    await informer('Projet introuvable', 'Ce projet n’existe plus sur cet appareil.');
    return aller('/', { remplacer: true });
  }

  /* ---------- chargement du brouillon ou du constat ---------- */
  let draft = null;
  let original = null;
  if (cid === 'brouillon') {
    draft = await st.getDraft(projectId);
    if (!draft) return versProjet();
    if (!brouillonsDeSession.contient(draft.id)) {
      // Réouverture de l'application (ou page rechargée) : on demande quoi faire.
      const choix = await demanderBrouillon(draft, { annulable: false });
      if (choix === 'abandonner') {
        await st.discardDraft(draft.id);
        toast('Brouillon abandonné');
        return versProjet();
      }
      if (choix !== 'reprendre') return versProjet();
      brouillonsDeSession.ajouter(draft.id);
    }
    if (draft.constatId) {
      original = await st.getConstat(draft.constatId);
      if (!original) {
        await st.discardDraft(draft.id);
        await informer('Constat introuvable', 'Le constat de ce brouillon a été supprimé.');
        return versProjet();
      }
    }
  } else {
    const existant = await st.getDraft(projectId);
    if (existant) return aller(`/projet/${projectId}/constat/brouillon`, { remplacer: true });
    original = await st.getConstat(cid);
    if (!original || original.projectId !== projectId) {
      await informer('Constat introuvable', 'Ce constat n’existe plus.');
      return versProjet();
    }
  }
  if (estObsolete()) return;

  const nouveau = !original;
  const numero = draft ? draft.numero : original.numero;
  const creeLe = draft ? draft.creeLe : original.creeLe;
  const donnees = structuredClone(
    draft
      ? draft.donnees
      : {
          description: original.description,
          sousLocalisation: original.sousLocalisation,
          categorieId: original.categorieId,
          criticite: original.criticite,
          statut: original.statut,
          position: original.position,
          photoIds: original.photoIds,
        },
  );

  /* ---------- enregistrement automatique ---------- */
  let minuteur = null;
  let aEnregistrer = false;
  let file = Promise.resolve(); // les enregistrements se suivent, jamais en parallèle
  let termine = false; // vrai après validation, suppression ou abandon
  const etat = h('p', { class: 'etat-enregistrement', role: 'status', 'aria-live': 'polite' });
  const zoneErreur = h('div');

  function marquerModifie() {
    aEnregistrer = true;
    etat.textContent = 'Modification en cours…';
    clearTimeout(minuteur);
    minuteur = setTimeout(enregistrerBrouillon, DELAI_ENREGISTREMENT);
  }

  /** Enregistre le brouillon maintenant. Renvoie une promesse résolue une fois écrit. */
  function enregistrerBrouillon() {
    clearTimeout(minuteur);
    file = file.then(async () => {
      if (!aEnregistrer || termine) return;
      aEnregistrer = false;
      try {
        if (!draft) {
          draft = await st.startEditDraft(original.id);
          brouillonsDeSession.ajouter(draft.id);
        }
        draft = await st.saveDraft({ ...draft, donnees: structuredClone(donnees) });
        etat.textContent = `Brouillon enregistré à ${new Date().toLocaleTimeString('fr-BE')}`;
        zoneErreur.replaceChildren();
      } catch (e) {
        aEnregistrer = true; // on réessaiera à la prochaine modification
        etat.textContent = 'Brouillon NON enregistré';
        zoneErreur.replaceChildren(
          bandeau(
            'danger',
            e instanceof StorageQuotaError ? e.message : 'Le brouillon n’a pas pu être enregistré : ' + e.message,
            ' ',
            bouton('Réessayer', () => {
              aEnregistrer = true;
              enregistrerBrouillon();
            }),
          ),
        );
      }
    });
    return file;
  }

  const surVisibilite = () => {
    if (document.visibilityState === 'hidden') enregistrerBrouillon();
  };
  document.addEventListener('visibilitychange', surVisibilite);
  window.addEventListener('pagehide', enregistrerBrouillon);
  setSaisieEnCours(true);

  /* ---------- interface ---------- */
  const btnValider = bouton('Enregistrer le constat', valider, { variante: 'primaire' });
  const contenu = page(conteneur, {
    titre: `Constat n° ${numero}`,
    sousTitre: `${nouveau ? 'Nouveau · ' : ''}Créé le ${dateHeure(creeLe)}`,
    retour: `/projet/${projectId}`,
    barreBas: [btnValider],
  });

  const description = h('textarea', {
    rows: 5,
    oninput: (e) => {
      donnees.description = e.target.value;
      marquerModifie();
    },
  });
  description.value = donnees.description ?? '';

  const sousLoc = h('input', {
    type: 'text',
    value: donnees.sousLocalisation ?? '',
    autocomplete: 'off',
    oninput: (e) => {
      donnees.sousLocalisation = e.target.value;
      marquerModifie();
    },
  });

  const categorie = h(
    'select',
    {
      onchange: (e) => {
        donnees.categorieId = e.target.value || null;
        marquerModifie();
      },
    },
    h('option', { value: '' }, '— Aucune —'),
    projet.categories.map((c) => h('option', { value: c.id }, c.nom)),
  );
  categorie.value = projet.categories.some((c) => c.id === donnees.categorieId) ? donnees.categorieId : '';

  const erreurCriticite = h('p', { class: 'erreur-champ', role: 'alert' });
  const boutonsCrit = CRITICITES.map((c) =>
    h(
      'button',
      {
        type: 'button',
        class: 'choix-criticite',
        style: { '--couleur': c.couleur, '--texte-crit': c.texte },
        'aria-pressed': String(donnees.criticite === c.id),
        onclick: () => {
          donnees.criticite = c.id;
          boutonsCrit.forEach((b, i) => b.setAttribute('aria-pressed', String(CRITICITES[i].id === c.id)));
          erreurCriticite.textContent = '';
          marquerModifie();
        },
      },
      c.label,
    ),
  );

  const boutonsStatut = STATUTS.map((s) =>
    h(
      'button',
      {
        type: 'button',
        class: 'segment',
        'aria-pressed': String(donnees.statut === s.id),
        onclick: () => {
          donnees.statut = s.id;
          boutonsStatut.forEach((b, i) => b.setAttribute('aria-pressed', String(STATUTS[i].id === s.id)));
          marquerModifie();
        },
      },
      s.label,
    ),
  );

  contenu.append(
    zoneErreur,
    h(
      'section',
      { class: 'section' },
      champ('Description', description),
      champ('Sous-localisation', sousLoc, 'Ex. : quai de chargement n° 2, local technique…'),
      champ('Catégorie de risque', categorie),
      h(
        'fieldset',
        { class: 'champ' },
        h('legend', {}, 'Criticité'),
        h('div', { class: 'grille-criticite' }, boutonsCrit),
        erreurCriticite,
      ),
      h('fieldset', { class: 'champ' }, h('legend', {}, 'Statut'), h('div', { class: 'segments' }, boutonsStatut)),
    ),
    etat,
    h(
      'section',
      { class: 'section section-actions' },
      !nouveau && draft ? bouton('Annuler mes modifications', annulerModifications, { variante: 'discret' }) : null,
      nouveau
        ? bouton('Abandonner ce constat', abandonner, { variante: 'danger', icone: 'poubelle' })
        : bouton('Supprimer le constat', supprimer, { variante: 'danger', icone: 'poubelle' }),
    ),
  );

  if (nouveau) description.focus();

  /* ---------- actions ---------- */
  async function valider() {
    if (!donnees.criticite) {
      erreurCriticite.textContent = 'Choisissez une criticité.';
      boutonsCrit[0].scrollIntoView({ block: 'center', behavior: 'smooth' });
      return;
    }
    btnValider.disabled = true;
    try {
      await enregistrerBrouillon();
      if (aEnregistrer) return; // l'enregistrement du brouillon a échoué : message déjà affiché
      if (draft) {
        await st.commitDraft(draft.id);
        brouillonsDeSession.retirer(draft.id);
      }
      termine = true;
      toast(`Constat n° ${numero} enregistré`);
      aller(`/projet/${projectId}`);
    } catch (e) {
      afficherErreur(e, 'Enregistrement impossible');
    } finally {
      btnValider.disabled = false;
    }
  }

  async function abandonner() {
    if (
      !(await confirmer('Abandonner ce constat ?', 'Ce nouveau constat et sa saisie seront effacés.', {
        oui: 'Abandonner',
        danger: true,
      }))
    )
      return;
    await file;
    termine = true;
    try {
      await st.discardDraft(draft.id);
      brouillonsDeSession.retirer(draft.id);
      aller(`/projet/${projectId}`);
    } catch (e) {
      termine = false;
      afficherErreur(e);
    }
  }

  async function annulerModifications() {
    if (
      !(await confirmer('Annuler les modifications ?', 'Le constat reviendra à sa dernière version enregistrée.', {
        oui: 'Annuler les modifications',
      }))
    )
      return;
    await file;
    termine = true;
    try {
      if (draft) await st.discardDraft(draft.id);
      if (draft) brouillonsDeSession.retirer(draft.id);
      aller(`/projet/${projectId}`);
    } catch (e) {
      termine = false;
      afficherErreur(e);
    }
  }

  async function supprimer() {
    const ok = await confirmer(
      `Supprimer le constat n° ${numero} ?`,
      'Le constat et ses photos seront définitivement supprimés. Son numéro ne sera pas réutilisé.',
      { oui: 'Supprimer', danger: true },
    );
    if (!ok) return;
    await file;
    termine = true;
    try {
      await st.deleteConstat(original.id);
      if (draft) brouillonsDeSession.retirer(draft.id);
      toast(`Constat n° ${numero} supprimé`);
      aller(`/projet/${projectId}`);
    } catch (e) {
      termine = false;
      afficherErreur(e);
    }
  }

  /* ---------- en quittant l'écran ---------- */
  return async () => {
    document.removeEventListener('visibilitychange', surVisibilite);
    window.removeEventListener('pagehide', enregistrerBrouillon);
    setSaisieEnCours(false);
    if (termine) return;
    await enregistrerBrouillon();
    if (!draft) return;
    // Brouillon sans aucun changement réel : inutile de le garder.
    if (!st.draftHasChanges(draft, original)) {
      await st.discardDraft(draft.id);
      brouillonsDeSession.retirer(draft.id);
    } else {
      toast('Brouillon conservé : vous pourrez le reprendre.');
    }
  };
}

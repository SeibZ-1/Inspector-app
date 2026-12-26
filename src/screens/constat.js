// Écran 4 : formulaire de constat, avec enregistrement automatique du brouillon.
//
// Principe :
// - chaque modification est copiée dans un BROUILLON enregistré automatiquement
//   (0,4 s après la dernière frappe, et immédiatement si la page passe en arrière-plan) ;
// - le constat réel n'est créé ou modifié qu'au clic sur « Enregistrer le constat ».
import { storageService as st, StorageQuotaError } from '../storage/storageService.js';
import { h, bouton, champ, icone } from '../ui/dom.js';
import { page, bandeau } from '../ui/layout.js';
import { aller } from '../router.js';
import { dateHeure } from '../domain/format.js';
import { CRITICITES, STATUTS } from '../domain/constants.js';
import { confirmer, informer, afficherErreur, toast, dialogue } from '../ui/dialog.js';
import { preparerPhoto, aplatirPhoto, masquerPhoto } from '../services/images.js';
import { editerAnnotations, choisirZonesMasquage } from '../ui/editeurPhoto.js';
import { memesAnnotations } from '../domain/annotations.js';
import { telecharger } from '../ui/fichiers.js';
import { nomFichier } from '../domain/format.js';
import { setSaisieEnCours, brouillonsDeSession } from '../ui/etat.js';
import { demanderBrouillon } from './ouvrirConstat.js';
import { ouvrirPlan, pastillesDuPlan, couleursPastille } from '../ui/planPleinEcran.js';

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
          annotations: {},
        },
  );
  donnees.annotations ??= {}; // brouillons créés avant la version 0.5.0

  /* ---------- enregistrement automatique ---------- */
  let minuteur = null;
  let aEnregistrer = false;
  let file = Promise.resolve(); // les enregistrements se suivent, jamais en parallèle
  let termine = false; // vrai après validation, suppression ou abandon
  const etat = h('p', { class: 'etat-enregistrement', role: 'status', 'aria-live': 'polite' });
  const zoneErreur = h('div');

  /** Ajoute une tâche à la file (les accès à la base se suivent, jamais en parallèle). */
  function enFile(tache) {
    const p = file.then(tache);
    file = p.catch(() => {});
    return p;
  }

  function marquerModifie() {
    aEnregistrer = true;
    etat.textContent = 'Modification en cours…';
    clearTimeout(minuteur);
    minuteur = setTimeout(enregistrerBrouillon, DELAI_ENREGISTREMENT);
  }

  /**
   * Enregistre le brouillon maintenant. Renvoie une promesse résolue une fois écrit.
   * forcer : enregistre (et crée le brouillon si besoin) même sans modification.
   */
  function enregistrerBrouillon(options) {
    clearTimeout(minuteur);
    if (options?.forcer === true) aEnregistrer = true;
    return enFile(async () => {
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

  /* ---------- photos ---------- */
  const urls = new Map(); // photoId -> adresse temporaire de la miniature
  const photosConnues = new Map((await st.getPhotos(donnees.photoIds)).map((p) => [p.id, p]));
  const grillePhotos = h('ul', { class: 'grille-photos', 'aria-label': 'Photos du constat' });
  const resumePhotos = h('p', { class: 'aide' });
  const idsAffiches = () => donnees.photoIds.filter((id) => photosConnues.has(id));
  const legende = (i) => `Photo ${numero}.${i + 1}`;
  /** Calque en cours : celui du brouillon s'il a été modifié, sinon celui enregistré. */
  const annotationsDe = (id) => donnees.annotations[id] ?? photosConnues.get(id)?.annotations ?? [];

  async function urlMiniature(id) {
    if (!urls.has(id)) {
      let b = await st.getThumbnailBlob(id);
      if (b && annotationsDe(id).length) b = await aplatirPhoto(b, annotationsDe(id)).catch(() => b);
      urls.set(id, b ? URL.createObjectURL(b) : '');
    }
    return urls.get(id);
  }
  function oublierMiniature(id) {
    if (urls.get(id)) URL.revokeObjectURL(urls.get(id));
    urls.delete(id);
  }

  async function rendrePhotos() {
    const ids = idsAffiches();
    resumePhotos.textContent = ids.length
      ? `${ids.length} photo${ids.length > 1 ? 's' : ''}. Touchez une photo pour l’agrandir.`
      : 'Aucune photo.';
    const items = [];
    for (const [i, id] of ids.entries()) {
      const leg = legende(i);
      items.push(
        h(
          'li',
          {},
          h(
            'figure',
            { class: 'photo' },
            h(
              'button',
              {
                type: 'button',
                class: 'photo-apercu',
                'aria-label': `Agrandir ${leg}`,
                onclick: () => voirPhoto(id, i),
              },
              h('img', { src: await urlMiniature(id), alt: leg, loading: 'lazy' }),
            ),
            h(
              'figcaption',
              {},
              leg,
              annotationsDe(id).length ? h('span', { class: 'etiquette' }, 'annotée') : null,
              photosConnues.get(id)?.masquee ? h('span', { class: 'etiquette' }, 'masquée') : null,
            ),
            h(
              'div',
              { class: 'photo-actions' },
              h(
                'button',
                {
                  type: 'button',
                  class: 'btn-icone',
                  'aria-label': `Annoter la ${leg}`,
                  title: 'Annoter',
                  onclick: () => annoter(id, i),
                },
                icone('pinceau'),
              ),
              h(
                'button',
                {
                  type: 'button',
                  class: 'btn-icone',
                  'aria-label': `Masquer une zone de la ${leg}`,
                  title: 'Masquer une zone (visage, plaque)',
                  onclick: () => masquer(id, i),
                },
                icone('masque'),
              ),
              h(
                'button',
                {
                  type: 'button',
                  class: 'btn-icone',
                  'aria-label': `Télécharger une copie de la ${leg}`,
                  title: 'Télécharger une copie',
                  onclick: () => telechargerPhoto(id, i),
                },
                icone('telecharger'),
              ),
              h(
                'button',
                {
                  type: 'button',
                  class: 'btn-icone btn-icone-danger',
                  'aria-label': `Supprimer la ${leg}`,
                  title: 'Supprimer',
                  onclick: () => retirerPhoto(id, i),
                },
                icone('poubelle'),
              ),
            ),
          ),
        ),
      );
    }
    grillePhotos.replaceChildren(...items);
  }

  const inputCamera = h('input', {
    type: 'file',
    accept: 'image/*',
    capture: 'environment',
    hidden: true,
    onchange: (e) => ajouterFichiers([...e.target.files]),
  });
  const inputGalerie = h('input', {
    type: 'file',
    accept: 'image/jpeg,image/png,image/*',
    multiple: true,
    hidden: true,
    onchange: (e) => ajouterFichiers([...e.target.files]),
  });

  /** Le brouillon est OBLIGATOIREMENT enregistré avant d'ouvrir l'appareil photo ou la galerie :
   *  Android peut fermer la page pendant la prise de vue. */
  async function ouvrirSelecteur(input) {
    await enregistrerBrouillon({ forcer: true });
    if (aEnregistrer) return; // échec de l'enregistrement : le message est déjà affiché
    input.value = '';
    input.click();
  }

  async function ajouterFichiers(fichiers) {
    if (!fichiers.length) return;
    const erreurs = [];
    let ajoutees = 0;
    for (const [i, f] of fichiers.entries()) {
      etat.textContent = `Traitement de la photo ${i + 1} sur ${fichiers.length}…`;
      let image;
      try {
        image = await preparerPhoto(f);
      } catch (e) {
        erreurs.push(e.message);
        continue;
      }
      try {
        await enFile(async () => {
          if (termine) return;
          if (!draft) {
            draft = await st.startEditDraft(original.id);
            brouillonsDeSession.ajouter(draft.id);
          }
          const r = await st.addPhotoToDraft(draft.id, image);
          photosConnues.set(r.photo.id, r.photo);
          donnees.photoIds = [...donnees.photoIds, r.photo.id];
          draft = { ...draft, majLe: r.draft.majLe };
          ajoutees++;
        });
      } catch (e) {
        erreurs.push(e instanceof StorageQuotaError ? e.message : `Photo non enregistrée : ${e.message}`);
        if (e instanceof StorageQuotaError) break;
      }
      await rendrePhotos();
    }
    etat.textContent = ajoutees
      ? `${ajoutees} photo${ajoutees > 1 ? 's ajoutées' : ' ajoutée'} au brouillon à ${new Date().toLocaleTimeString('fr-BE')}`
      : etat.textContent.replace(/^Traitement.*$/, '');
    if (erreurs.length) {
      await informer(
        erreurs.length > 1 ? 'Photos non ajoutées' : 'Photo non ajoutée',
        h(
          'ul',
          {},
          erreurs.map((m) => h('li', {}, m)),
        ),
      );
    }
  }

  async function retirerPhoto(id, i) {
    const ok = await confirmer(
      `Supprimer la ${legende(i)} ?`,
      'La photo sera définitivement supprimée à l’enregistrement du constat. Les photos suivantes seront renumérotées.',
      { oui: 'Supprimer', danger: true },
    );
    if (!ok) return;
    donnees.photoIds = donnees.photoIds.filter((x) => x !== id);
    marquerModifie();
    await rendrePhotos();
  }

  const nomPhoto = (i) => `${legende(i)} - ${nomFichier(projet.nom)}.jpg`;

  async function telechargerPhoto(id, i) {
    try {
      const blob = await st.getPhotoBlob(id);
      if (!blob) throw new Error('Photo introuvable.');
      telecharger(await aplatirPhoto(blob, annotationsDe(id)), nomPhoto(i));
      toast('Copie téléchargée');
    } catch (e) {
      afficherErreur(e);
    }
  }

  async function voirPhoto(id, i) {
    const blob = await st.getPhotoBlob(id);
    if (!blob) return informer('Photo introuvable', 'Cette photo n’existe plus.');
    const url = URL.createObjectURL(await aplatirPhoto(blob, annotationsDe(id)).catch(() => blob));
    const r = await dialogue({
      titre: legende(i),
      contenu: h('img', { src: url, alt: legende(i) }),
      boutons: [
        { texte: 'Annoter', valeur: 'annoter' },
        { texte: 'Télécharger une copie', valeur: 'telecharger' },
        { texte: 'Fermer', valeur: null, variante: 'primaire' },
      ],
      classe: 'visionneuse',
    });
    URL.revokeObjectURL(url);
    if (r === 'telecharger') telechargerPhoto(id, i);
    if (r === 'annoter') annoter(id, i);
  }

  async function annoter(id, i) {
    try {
      const meta = photosConnues.get(id);
      const blob = await st.getPhotoBlob(id);
      if (!blob || !meta) throw new Error('Photo introuvable.');
      const calque = await editerAnnotations({
        blob,
        largeur: meta.largeur,
        hauteur: meta.hauteur,
        annotations: annotationsDe(id),
        titre: legende(i),
      });
      if (!calque) return;
      if (memesAnnotations(calque, meta.annotations ?? [])) delete donnees.annotations[id];
      else donnees.annotations[id] = calque;
      marquerModifie();
      oublierMiniature(id);
      await rendrePhotos();
      toast('Annotations enregistrées dans le brouillon');
    } catch (e) {
      afficherErreur(e);
    }
  }

  async function masquer(id, i) {
    try {
      const meta = photosConnues.get(id);
      const blob = await st.getPhotoBlob(id);
      if (!blob || !meta) throw new Error('Photo introuvable.');
      const zones = await choisirZonesMasquage({
        blob,
        largeur: meta.largeur,
        hauteur: meta.hauteur,
        titre: legende(i),
        dejaExportee: !!projet.dernierExportZip,
      });
      if (!zones) return;
      etat.textContent = 'Masquage en cours…';
      const image = await masquerPhoto(blob, zones);
      const maj = await enFile(() => st.maskPhoto(id, image));
      photosConnues.set(id, maj);
      oublierMiniature(id);
      await rendrePhotos();
      etat.textContent = `${legende(i)} masquée définitivement.`;
      toast('Zone masquée définitivement');
    } catch (e) {
      etat.textContent = '';
      afficherErreur(e, 'Masquage non appliqué');
    }
  }

  /* ---------- localisation sur un plan ---------- */
  const plans = await st.listPlans(projectId);
  const autresConstats = plans.length ? await st.listConstats(projectId) : [];
  const zonePlan = h('div', { class: 'zone-plan' });

  function rendrePlan() {
    const pl = plans.find((p) => p.id === donnees.position?.planId);
    if (!plans.length) {
      zonePlan.replaceChildren(
        h('p', { class: 'aide' }, 'Aucun plan dans ce projet. Ajoutez-en depuis la page du projet (bouton « Plans »).'),
      );
      return;
    }
    zonePlan.replaceChildren(
      pl
        ? h(
            'p',
            { class: 'plan-etat' },
            h('span', { class: 'pastille-mini', style: { background: couleursPastille(donnees.criticite).couleur } }),
            'Placé sur ',
            h('strong', {}, pl.nom),
          )
        : h('p', { class: 'plan-etat' }, 'Non localisé sur un plan.'),
      h(
        'div',
        { class: 'boutons-photo' },
        pl ? bouton('Modifier la position', () => placer(pl), { icone: 'epingle' }) : null,
        bouton(pl ? 'Changer de plan' : 'Placer sur un plan', () => choisirPlan(), { icone: 'plan' }),
        pl ? bouton('Retirer du plan', retirerDuPlan, { variante: 'discret' }) : null,
      ),
    );
  }

  async function choisirPlan() {
    let pl = plans[0];
    if (plans.length > 1) {
      const id = await dialogue({
        titre: 'Choisir le plan',
        contenu: h('p', {}, `Sur quel plan placer le constat n° ${numero} ?`),
        boutons: [...plans.map((p) => ({ texte: p.nom, valeur: p.id })), { texte: 'Annuler', valeur: null }],
        classe: 'choix-liste',
      });
      if (!id) return;
      pl = plans.find((p) => p.id === id);
    }
    await placer(pl);
  }

  async function placer(pl) {
    try {
      const blob = await st.getPlanBlob(pl.id);
      if (!blob) throw new Error('Image du plan introuvable.');
      const actuel = donnees.position?.planId === pl.id ? donnees.position : null;
      const pos = await ouvrirPlan({
        plan: pl,
        blob,
        pastilles: pastillesDuPlan(autresConstats, pl.id, { sauf: original?.id }),
        active: { numero, criticite: donnees.criticite, x: actuel?.x, y: actuel?.y },
      });
      if (!pos) return;
      donnees.position = { planId: pl.id, x: arrondi(pos.x), y: arrondi(pos.y) };
      marquerModifie();
      rendrePlan();
      toast(`Constat placé sur « ${pl.nom} »`);
    } catch (e) {
      afficherErreur(e);
    }
  }

  async function retirerDuPlan() {
    if (!(await confirmer('Retirer du plan ?', 'Le constat ne sera plus localisé sur un plan.', { oui: 'Retirer' }))) {
      return;
    }
    donnees.position = null;
    marquerModifie();
    rendrePlan();
  }

  const arrondi = (v) => Math.round(v * 10000) / 10000;

  await rendrePhotos();
  rendrePlan();
  if (estObsolete()) return;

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
    h('section', { class: 'section' }, h('h2', {}, 'Localisation sur un plan'), zonePlan),
    h(
      'section',
      { class: 'section' },
      h('h2', {}, 'Photos'),
      h(
        'div',
        { class: 'boutons-photo' },
        bouton('Prendre une photo', () => ouvrirSelecteur(inputCamera), { icone: 'appareil' }),
        bouton('Choisir dans la galerie', () => ouvrirSelecteur(inputGalerie), { icone: 'galerie' }),
      ),
      inputCamera,
      inputGalerie,
      resumePhotos,
      grillePhotos,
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
    for (const u of urls.values()) if (u) URL.revokeObjectURL(u);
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

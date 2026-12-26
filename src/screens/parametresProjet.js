// Écran 2 : paramètres du projet (création ou modification).
import { storageService as st } from '../storage/storageService.js';
import { h, bouton, champ, icone } from '../ui/dom.js';
import { page, bandeau } from '../ui/layout.js';
import { aller } from '../router.js';
import { aujourdHuiISO, nouvelId, dateHeure } from '../domain/format.js';
import { CATEGORIES_DE_DEPART } from '../domain/constants.js';
import { exporterProjet, purgerPhotos } from './actionsSauvegarde.js';
import { dialogue, confirmer, informer, afficherErreur, toast } from '../ui/dialog.js';

export async function ecranParametresProjet(conteneur, { id }) {
  const creation = id === 'nouveau';
  const projet = creation ? null : await st.getProject(id);
  if (!creation && !projet) {
    await informer('Projet introuvable', 'Ce projet n’existe plus sur cet appareil.');
    return aller('/', { remplacer: true });
  }

  /* ---------- état local (enregistré seulement au clic sur « Enregistrer ») ---------- */
  const dernierAuteur = await st.getSetting('dernierAuteur', '');
  const valeurs = creation
    ? {
        nom: '',
        localisation: '',
        dateVisite: aujourdHuiISO(),
        auteur: dernierAuteur,
        participants: '',
        description: '',
      }
    : { ...projet };
  let categories = creation ? null : projet.categories.map((c) => ({ ...c }));
  const reaffectations = {}; // { idSupprime: idRemplacement }
  const utilisations = creation ? {} : await st.countConstatsByCategory(id);
  let modifie = false;

  if (creation) {
    // Liste de départ : créée par storageService si on ne fournit rien ; on l'affiche ici pour l'éditer.
    categories = CATEGORIES_DE_DEPART.map((nom) => ({ id: nouvelId(), nom }));
  }

  const retour = async () => {
    if (
      modifie &&
      !(await confirmer('Quitter sans enregistrer ?', 'Les modifications de cette page seront perdues.', {
        oui: 'Quitter',
      }))
    )
      return;
    aller(creation ? '/' : `/projet/${id}`);
  };

  const btnEnregistrer = bouton(creation ? 'Créer le projet' : 'Enregistrer', enregistrer, { variante: 'primaire' });
  const contenu = page(conteneur, {
    titre: creation ? 'Nouveau projet' : 'Paramètres du projet',
    sousTitre: creation ? null : projet.nom,
    retour,
    barreBas: [btnEnregistrer],
  });

  /* ---------- champs ---------- */
  const entree = (cle, props = {}) => {
    const el = h(props.multiligne ? 'textarea' : 'input', {
      type: props.multiligne ? null : props.type || 'text',
      value: valeurs[cle] ?? '',
      rows: props.multiligne ? 4 : null,
      required: props.requis || null,
      autocomplete: 'off',
      oninput: (e) => {
        valeurs[cle] = e.target.value;
        modifie = true;
      },
    });
    if (props.multiligne) el.value = valeurs[cle] ?? '';
    return el;
  };

  const champNom = entree('nom', { requis: true });
  contenu.append(
    h(
      'section',
      { class: 'section' },
      champ('Nom du projet (obligatoire)', champNom),
      champ('Localisation', entree('localisation')),
      champ('Date de la visite', entree('dateVisite', { type: 'date' })),
      champ('Auteur', entree('auteur'), creation && dernierAuteur ? 'Prérempli avec le dernier auteur encodé.' : null),
      champ('Participants', entree('participants', { multiligne: true })),
      champ('Description / contexte', entree('description', { multiligne: true })),
    ),
  );

  /* ---------- catégories ---------- */
  const listeCat = h('ul', { class: 'liste-categories' });
  const nouvelleCat = h('input', { type: 'text', placeholder: 'Nouvelle catégorie', autocomplete: 'off' });
  const ajouterCat = () => {
    const nom = nouvelleCat.value.trim();
    if (!nom) return;
    if (categories.some((c) => c.nom.toLocaleLowerCase('fr') === nom.toLocaleLowerCase('fr'))) {
      return informer('Catégorie existante', `La catégorie « ${nom} » existe déjà.`);
    }
    categories.push({ id: nouvelId(), nom });
    nouvelleCat.value = '';
    modifie = true;
    rendreCategories();
  };
  nouvelleCat.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      ajouterCat();
    }
  });

  function rendreCategories() {
    listeCat.replaceChildren(
      ...categories.map((cat) => {
        const n = utilisations[cat.id] || 0;
        const input = h('input', {
          type: 'text',
          value: cat.nom,
          'aria-label': 'Nom de la catégorie',
          oninput: (e) => {
            cat.nom = e.target.value;
            modifie = true;
          },
        });
        return h(
          'li',
          { class: 'ligne-categorie' },
          input,
          h('span', { class: 'compteur', title: 'Constats liés' }, n ? `${n}` : ''),
          h(
            'button',
            {
              type: 'button',
              class: 'btn-icone btn-icone-danger',
              'aria-label': `Supprimer la catégorie ${cat.nom}`,
              title: 'Supprimer',
              onclick: () => supprimerCategorie(cat),
            },
            icone('poubelle'),
          ),
        );
      }),
    );
  }

  async function supprimerCategorie(cat) {
    const n = utilisations[cat.id] || 0;
    const autres = categories.filter((c) => c.id !== cat.id);
    if (n === 0) {
      categories = autres;
      modifie = true;
      return rendreCategories();
    }
    if (autres.length === 0) {
      return informer(
        'Suppression impossible',
        `« ${cat.nom} » est utilisée par ${n} constat${n > 1 ? 's' : ''}. Ajoutez d’abord une autre catégorie pour pouvoir les réaffecter.`,
      );
    }
    const choix = h(
      'select',
      {},
      autres.map((c) => h('option', { value: c.id }, c.nom.trim() || '(sans nom)')),
    );
    const r = await dialogue({
      titre: 'Catégorie utilisée',
      contenu: [
        h(
          'p',
          {},
          `« ${cat.nom} » est utilisée par ${n} constat${n > 1 ? 's' : ''}. Choisissez la catégorie qui la remplacera :`,
        ),
        champ('Réaffecter vers', choix),
      ],
      boutons: [
        { texte: 'Annuler', valeur: null },
        { texte: 'Réaffecter et supprimer', valeur: () => choix.value, variante: 'danger' },
      ],
    });
    if (!r) return;
    // Les réaffectations qui pointaient vers la catégorie supprimée suivent
    for (const k of Object.keys(reaffectations)) if (reaffectations[k] === cat.id) reaffectations[k] = r;
    reaffectations[cat.id] = r;
    utilisations[r] = (utilisations[r] || 0) + n;
    delete utilisations[cat.id];
    categories = autres;
    modifie = true;
    rendreCategories();
  }

  rendreCategories();
  contenu.append(
    h(
      'section',
      { class: 'section' },
      h('h2', {}, 'Catégories de risques'),
      h(
        'p',
        { class: 'aide' },
        'Le chiffre indique le nombre de constats liés. Un renommage s’applique à tous ces constats.',
      ),
      listeCat,
      h('div', { class: 'ligne-ajout' }, nouvelleCat, bouton('Ajouter', ajouterCat, { icone: 'plus' })),
    ),
  );

  /* ---------- actions (projet existant uniquement) ---------- */
  const infoExport = h('p', { class: 'aide' });
  const btnPurger = bouton('Purger les photos locales', purger);
  const raisonPurge = h('p', { class: 'aide' });

  /** Met à jour l'état du bouton de purge et la date du dernier export. */
  async function majActions() {
    const p = await st.getProject(id);
    const n = await st.countPhotos(id);
    infoExport.textContent = p.dernierExportZip
      ? `Dernier export : ${dateHeure(p.dernierExportZip)}${st.purgeAutorisee(p) ? '.' : ' (projet modifié depuis).'}`
      : 'Aucun export .zip pour l’instant.';
    btnPurger.disabled = n === 0 || !st.purgeAutorisee(p);
    raisonPurge.textContent =
      n === 0
        ? 'Aucune photo à purger.'
        : st.purgeAutorisee(p)
          ? `${n} photo(s) sur cet appareil.`
          : `Bloqué : exportez d’abord le projet (.zip). Aucun export depuis la dernière modification. (${n} photo(s))`;
  }

  async function exporter() {
    if (modifie) {
      await informer(
        'Modifications non enregistrées',
        'Enregistrez d’abord les modifications de cette page : l’export contient la dernière version enregistrée.',
      );
      return;
    }
    await exporterProjet(id);
    await majActions();
  }

  async function purger() {
    if (await purgerPhotos(id)) await majActions();
  }

  if (!creation) {
    await majActions();
    contenu.append(
      h(
        'section',
        { class: 'section' },
        h('h2', {}, 'Actions'),
        bouton('Exporter le projet (.zip)', exporter, { icone: 'telecharger' }),
        infoExport,
        btnPurger,
        raisonPurge,
        bouton('Supprimer le projet', supprimerProjet, { variante: 'danger', icone: 'poubelle' }),
      ),
    );
  }

  async function enregistrer() {
    if (!valeurs.nom?.trim()) {
      champNom.focus();
      return informer('Nom manquant', 'Le nom du projet est obligatoire.');
    }
    btnEnregistrer.disabled = true;
    try {
      const champs = {
        nom: valeurs.nom,
        localisation: valeurs.localisation,
        dateVisite: valeurs.dateVisite || aujourdHuiISO(),
        auteur: valeurs.auteur,
        participants: valeurs.participants,
        description: valeurs.description,
        categories,
      };
      if (creation) {
        const p = await st.createProject(champs);
        modifie = false;
        toast('Projet créé');
        aller(`/projet/${p.id}`, { remplacer: true });
      } else {
        await st.updateProject(id, { ...champs, reaffectations });
        modifie = false;
        toast('Projet enregistré');
        aller(`/projet/${id}`);
      }
    } catch (e) {
      afficherErreur(e, 'Enregistrement impossible');
    } finally {
      btnEnregistrer.disabled = false;
    }
  }

  async function supprimerProjet() {
    const p = await st.getProject(id);
    const sansRapport = !p.dernierRapport || p.dernierRapport < p.modifieLe;
    const ok = await confirmer(
      'Supprimer le projet ?',
      [
        h(
          'p',
          {},
          `Le projet « ${p.nom} », tous ses constats, plans et photos seront définitivement supprimés de cet appareil.`,
        ),
        sansRapport
          ? bandeau(
              'alerte',
              h('strong', {}, 'Attention : '),
              'aucun rapport Word n’a été généré depuis la dernière modification' +
                (p.dernierRapport ? ` (dernier rapport : ${dateHeure(p.dernierRapport)}).` : '.'),
            )
          : null,
        h('p', {}, 'Cette action est irréversible.'),
      ],
      { oui: 'Supprimer définitivement', danger: true },
    );
    if (!ok) return;
    try {
      await st.deleteProject(id);
      modifie = false;
      toast('Projet supprimé');
      aller('/', { remplacer: true });
    } catch (e) {
      afficherErreur(e, 'Suppression impossible');
    }
  }

  if (creation) champNom.focus();
}

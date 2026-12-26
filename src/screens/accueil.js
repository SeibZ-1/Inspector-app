// Écran 1 : accueil, liste des projets en cours.
import { storageService as st } from '../storage/storageService.js';
import { h, bouton, icone } from '../ui/dom.js';
import { page, bandeau } from '../ui/layout.js';
import { aller } from '../router.js';
import { dateCourte, plusVieuxQue, taille } from '../domain/format.js';
import { MOIS_AVANT_RAPPEL } from '../domain/constants.js';
import { etatPersistance } from '../persistance.js';
import { VERSION_APP } from '../version.js';
import { importerProjet } from './actionsSauvegarde.js';

export async function ecranAccueil(conteneur) {
  const contenu = page(conteneur, {
    titre: 'Mes projets',
    sousTitre: 'Constats de visite des lieux de travail',
    actions: [
      h(
        'button',
        {
          type: 'button',
          class: 'btn-icone',
          'aria-label': 'Paramètres',
          title: 'Paramètres',
          onclick: () => aller('/parametres'),
        },
        icone('reglages'),
      ),
    ],
  });

  const projets = await st.listProjects();

  contenu.append(
    h(
      'div',
      { class: 'actions-accueil' },
      bouton('Nouveau projet', () => aller('/projet/nouveau/parametres'), { variante: 'primaire', icone: 'plus' }),
      bouton(
        'Importer un projet (.zip)',
        async () => {
          const p = await importerProjet();
          if (p) aller(`/projet/${p.id}`);
        },
        { icone: 'envoyer' },
      ),
    ),
  );

  if (projets.length === 0) {
    contenu.append(
      h(
        'div',
        { class: 'vide' },
        h('p', {}, 'Aucun projet pour le moment.'),
        h('p', {}, 'Touchez « Nouveau projet » pour commencer une visite.'),
      ),
    );
  } else {
    contenu.append(h('ul', { class: 'liste-cartes', 'aria-label': 'Projets' }, projets.map(carteProjet)));
  }

  contenu.append(await piedDePage());
}

function carteProjet(p) {
  const inutilise = plusVieuxQue(p.modifieLe, MOIS_AVANT_RAPPEL);
  return h(
    'li',
    {},
    h(
      'a',
      { class: 'carte carte-projet' + (inutilise ? ' carte-inutilisee' : ''), href: `#/projet/${p.id}` },
      inutilise ? h('p', { class: 'mention-inutilise' }, icone('alerte'), 'Projet inutilisé. À supprimer ?') : null,
      h('h2', { class: 'carte-titre' }, p.nom),
      p.localisation ? h('p', { class: 'carte-ligne' }, p.localisation) : null,
      h(
        'p',
        { class: 'carte-meta' },
        h('span', {}, `${p.nbConstats} constat${p.nbConstats > 1 ? 's' : ''}`),
        h('span', {}, `Modifié le ${dateCourte(p.modifieLe.slice(0, 10))}`),
      ),
      p.aBrouillon ? h('p', { class: 'pastille-info' }, icone('brouillon'), 'Brouillon de constat en cours') : null,
    ),
  );
}

async function piedDePage() {
  const pied = h('footer', { class: 'pied' });
  const persistance = etatPersistance();
  if (persistance && !persistance.persisted) {
    pied.append(
      bandeau(
        'alerte',
        h('strong', {}, 'Stockage non garanti. '),
        persistance.supported
          ? 'Le navigateur n’a pas accordé le stockage persistant : il pourrait effacer les données en cas de manque d’espace. ' +
              'Installez l’application sur l’écran d’accueil (menu ⋮ → « Installer l’application ») puis rouvrez-la, ' +
              'et exportez régulièrement vos projets en .zip.'
          : 'Ce navigateur ne permet pas de protéger les données contre un effacement automatique. Exportez régulièrement vos projets.',
      ),
    );
  }
  const est = await st.getEstimate();
  pied.append(
    h(
      'p',
      { class: 'aide' },
      est
        ? `Espace utilisé sur cet appareil : ${taille(est.usage)} sur ${taille(est.quota)} disponibles.`
        : 'Espace utilisé : information non disponible sur ce navigateur.',
    ),
    h('p', { class: 'aide' }, `Version ${VERSION_APP}`),
  );
  return pied;
}

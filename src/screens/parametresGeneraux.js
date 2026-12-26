// Paramètres généraux : modèle du rapport Word, stockage, version.
import { storageService as st } from '../storage/storageService.js';
import { h, bouton } from '../ui/dom.js';
import { page, bandeau } from '../ui/layout.js';
import { confirmer, dialogue, afficherErreur, attente, toast } from '../ui/dialog.js';
import { choisirFichiers, telecharger } from '../ui/fichiers.js';
import { infoModele, chargerModele, enregistrerModelePerso, retablirModeleDefaut } from '../services/rapport/modele.js';
import { verifierModele, listeBalises } from '../services/rapport/balises.js';
import { dateHeure, taille } from '../domain/format.js';
import { etatPersistance } from '../persistance.js';
import { VERSION_APP } from '../version.js';

const TYPE_DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

export async function ecranParametresGeneraux(conteneur) {
  const contenu = page(conteneur, { titre: 'Paramètres', retour: '/' });

  /* ---------- modèle Word ---------- */
  const zoneModele = h('div');
  async function rendreModele() {
    const info = await infoModele();
    zoneModele.replaceChildren(
      h('p', {}, 'Modèle utilisé : ', h('strong', {}, info.nom)),
      info.personnalise
        ? h('p', { class: 'aide' }, `Chargé le ${dateHeure(info.chargeLe)} (${taille(info.taille)}).`)
        : null,
      h(
        'div',
        { class: 'section-actions' },
        bouton('Télécharger le modèle actuel', telechargerModele, { icone: 'telecharger' }),
        bouton('Charger un autre modèle (.docx)', chargerAutre, { icone: 'envoyer' }),
        info.personnalise ? bouton('Revenir au modèle fourni', retablir, { variante: 'danger' }) : null,
      ),
    );
  }

  async function telechargerModele() {
    try {
      const m = await chargerModele();
      const nom = m.personnalise ? m.nom : 'Modele rapport de visite.docx';
      telecharger(new Blob([m.donnees], { type: TYPE_DOCX }), nom);
    } catch (e) {
      afficherErreur(e);
    }
  }

  async function chargerAutre() {
    const [f] = await choisirFichiers({ accept: '.docx,' + TYPE_DOCX });
    if (!f) return;
    const att = attente('Vérification du modèle…');
    let erreurs;
    try {
      erreurs = await verifierModele(await f.arrayBuffer());
    } catch (e) {
      erreurs = ['Le fichier n’a pas pu être lu : ' + e.message];
    }
    att.fermer();
    if (erreurs.length) {
      await dialogue({
        titre: 'Modèle refusé',
        contenu: [
          h('p', {}, `« ${f.name} » contient des erreurs de balises. Il n’a pas été enregistré :`),
          h(
            'ul',
            {},
            erreurs.map((m) => h('li', {}, m)),
          ),
        ],
        boutons: [{ texte: 'OK', valeur: true, variante: 'primaire' }],
      });
      return;
    }
    try {
      await enregistrerModelePerso(f);
      toast('Nouveau modèle enregistré');
      await rendreModele();
    } catch (e) {
      afficherErreur(e, 'Modèle non enregistré');
    }
  }

  async function retablir() {
    if (!(await confirmer('Revenir au modèle fourni ?', 'Le modèle personnalisé sera retiré de cet appareil.'))) return;
    await retablirModeleDefaut();
    toast('Modèle fourni rétabli');
    await rendreModele();
  }

  await rendreModele();

  const balises = listeBalises().map((l) =>
    l.boucle
      ? h('p', {}, h('strong', {}, `Liste {#${l.boucle}} … {/${l.boucle}}`), ` (dans ${l.niveau})`)
      : h(
          'p',
          {},
          h('em', {}, `${l.niveau} – `),
          [...l.champs.map((c) => `{${c}}`), ...l.conditions.map((c) => `{#${c}}…{/${c}}`)].join(', '),
        ),
  );

  contenu.append(
    h(
      'section',
      { class: 'section' },
      h('h2', {}, 'Modèle du rapport Word'),
      h(
        'p',
        { class: 'aide' },
        'Pour changer la mise en page : téléchargez le modèle, modifiez-le dans Word en gardant les balises entre accolades, puis chargez-le ici. Il est vérifié avant d’être accepté.',
      ),
      zoneModele,
      h('details', { class: 'balises' }, h('summary', {}, 'Balises disponibles'), balises),
    ),
  );

  /* ---------- stockage ---------- */
  const est = await st.getEstimate();
  const pers = etatPersistance();
  contenu.append(
    h(
      'section',
      { class: 'section' },
      h('h2', {}, 'Stockage sur cet appareil'),
      h(
        'p',
        {},
        est
          ? `Espace utilisé : ${taille(est.usage)} sur ${taille(est.quota)} disponibles.`
          : 'Espace utilisé : information non disponible sur ce navigateur.',
      ),
      pers?.persisted
        ? h('p', {}, 'Stockage persistant : accordé.')
        : bandeau('alerte', 'Stockage persistant non accordé : exportez régulièrement vos projets (.zip).'),
    ),
    h(
      'section',
      { class: 'section' },
      h('h2', {}, 'Licences'),
      h(
        'p',
        { class: 'aide' },
        'Utilisation, copie et modification gratuites ; vente interdite ; sans garantie. Seul le texte de la licence fait foi.',
      ),
      h(
        'div',
        { class: 'section-actions' },
        bouton('Licence de l’application', () => afficherTexte('Licence de l’application', 'licence'), {
          icone: 'document',
        }),
        bouton('Licences des bibliothèques', () => afficherTexte('Licences des bibliothèques', 'bibliotheques'), {
          icone: 'document',
        }),
      ),
    ),
    h('p', { class: 'aide' }, `Version ${VERSION_APP}`),
  );
}

/** Textes intégrés à l'application (disponibles hors ligne), chargés seulement à la demande. */
const TEXTES = {
  licence: () => import('../../LICENSE?raw'),
  bibliotheques: () => import('../../THIRD-PARTY-NOTICES.md?raw'),
};

async function afficherTexte(titre, cle) {
  try {
    const { default: texte } = await TEXTES[cle]();
    await dialogue({
      titre,
      contenu: h('pre', { class: 'texte-licence' }, texte),
      boutons: [{ texte: 'Fermer', valeur: true, variante: 'primaire' }],
      classe: 'dialogue-large',
    });
  } catch (e) {
    afficherErreur(e, 'Texte indisponible');
  }
}

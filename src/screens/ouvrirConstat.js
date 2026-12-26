// Ouverture d'un constat (nouveau ou existant) en tenant compte du brouillon en cours.
import { storageService as st } from '../storage/storageService.js';
import { h } from '../ui/dom.js';
import { dialogue } from '../ui/dialog.js';
import { aller } from '../router.js';
import { dateHeure } from '../domain/format.js';
import { brouillonsDeSession } from '../ui/etat.js';

/** Demande quoi faire d'un brouillon existant : 'reprendre' | 'abandonner' | null (annuler). */
export function demanderBrouillon(draft, { annulable = true } = {}) {
  const type = draft.constatId ? `modification du constat n° ${draft.numero}` : `nouveau constat n° ${draft.numero}`;
  const boutons = [
    { texte: 'Abandonner', valeur: 'abandonner', variante: 'danger' },
    { texte: 'Reprendre le brouillon', valeur: 'reprendre', variante: 'primaire' },
  ];
  if (annulable) boutons.unshift({ texte: 'Annuler', valeur: null });
  return dialogue({
    titre: 'Brouillon en cours',
    contenu: [
      h('p', {}, `Un brouillon non enregistré existe pour ce projet : ${type}.`),
      h('p', { class: 'aide' }, `Dernière saisie : ${dateHeure(draft.majLe)}.`),
      draft.constatId
        ? h('p', {}, 'Abandonner conserve la dernière version enregistrée du constat.')
        : h('p', {}, 'Abandonner efface ce nouveau constat.'),
    ],
    boutons,
  });
}

/**
 * @param {string} projectId
 * @param {'nouveau'|string} cible  'nouveau' ou id d'un constat existant
 */
export async function ouvrirConstat(projectId, cible) {
  const draft = await st.getDraft(projectId);
  const versBrouillon = () => aller(`/projet/${projectId}/constat/brouillon`);
  if (draft) {
    const memeCible = cible !== 'nouveau' && draft.constatId === cible;
    if (memeCible && brouillonsDeSession.contient(draft.id)) return versBrouillon();
    const choix = await demanderBrouillon(draft);
    if (choix === 'reprendre') {
      brouillonsDeSession.ajouter(draft.id);
      return versBrouillon();
    }
    if (choix !== 'abandonner') return; // annulé
    await st.discardDraft(draft.id);
    brouillonsDeSession.retirer(draft.id);
  }
  if (cible === 'nouveau') {
    const nouveau = await st.startNewDraft(projectId);
    brouillonsDeSession.ajouter(nouveau.id);
    return versBrouillon();
  }
  // Constat existant : le brouillon ne sera créé qu'à la première modification.
  aller(`/projet/${projectId}/constat/${cible}`);
}

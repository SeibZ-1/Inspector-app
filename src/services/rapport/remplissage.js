// Remplissage du modèle Word avec easy-template-x (version 8.1.2, testée avec le modèle fourni).
import {
  TemplateHandler,
  TemplateHandlerOptions,
  UnclosedTagError,
  UnopenedTagError,
  MissingCloseDelimiterError,
  MissingStartDelimiterError,
  TagOptionsParseError,
  TemplateFileError,
} from 'easy-template-x';
import { verifierModele } from './balises.js';
import { nomFichier, aujourdHuiISO } from '../../domain/format.js';

export class ModeleError extends Error {
  /** @param {string[]} erreurs  messages compréhensibles */
  constructor(erreurs) {
    super(erreurs.join('\n'));
    this.name = 'ModeleError';
    this.erreurs = erreurs;
  }
}

/** Traduit une erreur d'easy-template-x en message compréhensible. */
export function traduireErreurModele(e) {
  if (e instanceof UnclosedTagError) return `La balise {#${e.tagName}} n’est pas fermée : ajoutez {/${e.tagName}}.`;
  if (e instanceof UnopenedTagError)
    return `La balise de fin {/${e.tagName}} n’a pas de balise d’ouverture {#${e.tagName}}.`;
  if (e instanceof MissingCloseDelimiterError)
    return `Accolade fermante « } » manquante après « ${e.openDelimiterText} ».`;
  if (e instanceof MissingStartDelimiterError)
    return `Accolade ouvrante « { » manquante avant « ${e.closeDelimiterText} ».`;
  if (e instanceof TagOptionsParseError) return `Balise illisible : ${e.tagRawText}.`;
  if (e instanceof TemplateFileError) return 'Le fichier modèle n’est pas un document Word (.docx) valide.';
  return 'Erreur lors du remplissage du modèle : ' + (e?.message || String(e));
}

/**
 * Vérifie puis remplit le modèle.
 * @param {ArrayBuffer|Uint8Array|Blob} modele  fichier .docx
 * @param {object} donnees                  résultat de preparerDonneesRapport()
 * @returns {Promise<ArrayBuffer>} document rempli
 * @throws {ModeleError}
 */
export async function remplirModele(modele, donnees) {
  // easy-template-x attend un ArrayBuffer (navigateur) : on convertit les autres formats
  if (typeof Blob !== 'undefined' && modele instanceof Blob) modele = await modele.arrayBuffer();
  else if (ArrayBuffer.isView(modele)) {
    modele = modele.buffer.slice(modele.byteOffset, modele.byteOffset + modele.byteLength);
  }
  const erreurs = await verifierModele(modele);
  if (erreurs.length) throw new ModeleError(erreurs);
  const handler = new TemplateHandler(new TemplateHandlerOptions({ preferParagraphLoops: true }));
  try {
    return await handler.process(modele, donnees);
  } catch (e) {
    throw new ModeleError([traduireErreurModele(e)]);
  }
}

/** « Rapport de visite - [nom du projet] - [AAAA-MM-JJ].docx » (date de la visite). */
export function nomFichierRapport(projet) {
  return `Rapport de visite - ${nomFichier(projet.nom)} - ${(projet.dateVisite || aujourdHuiISO()).slice(0, 10)}.docx`;
}

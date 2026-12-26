// Demande de stockage persistant, faite une fois au démarrage.
import { storageService as st } from './storage/storageService.js';

let etat = null;

export async function demanderPersistance() {
  etat = await st.requestPersistence();
  return etat;
}

/** { supported, persisted } ou null si pas encore demandé. */
export function etatPersistance() {
  return etat;
}

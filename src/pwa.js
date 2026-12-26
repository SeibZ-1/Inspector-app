// Service worker : fonctionnement hors ligne et mises à jour.
//
// Une nouvelle version est téléchargée en arrière-plan puis MISE EN ATTENTE.
// Le bandeau « Mise à jour disponible » n'apparaît jamais pendant la saisie
// d'un constat ; la nouvelle version ne s'installe qu'après un clic.
import { registerSW } from 'virtual:pwa-register';
import { h, bouton } from './ui/dom.js';
import { definirBandeau, retirerBandeau } from './ui/bandeauxGlobaux.js';
import { estSaisieEnCours, onSaisieChange } from './ui/etat.js';
import { toast } from './ui/dialog.js';

let miseAJourEnAttente = false;
let installer = null;

function afficherBandeau() {
  if (!miseAJourEnAttente || estSaisieEnCours()) {
    retirerBandeau('maj');
    return;
  }
  definirBandeau(
    'maj',
    'info',
    h('strong', {}, 'Mise à jour disponible. '),
    'Vos données sont conservées. ',
    bouton('Installer maintenant', () => installer?.(true), { variante: 'primaire' }),
  );
}

export function demarrerPWA() {
  if (!('serviceWorker' in navigator)) return;
  installer = registerSW({
    immediate: true,
    onNeedRefresh() {
      miseAJourEnAttente = true;
      afficherBandeau();
    },
    onOfflineReady() {
      toast('Application prête à fonctionner hors ligne.', 5000);
    },
    onRegisteredSW(_url, registration) {
      if (!registration) return;
      // Recherche de mise à jour au retour sur l'application et toutes les heures
      const verifier = () => navigator.onLine && registration.update().catch(() => {});
      document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && verifier());
      setInterval(verifier, 60 * 60 * 1000);
    },
    onRegisterError(e) {
      console.error('Service worker non enregistré', e);
    },
  });
  onSaisieChange(afficherBandeau);
}

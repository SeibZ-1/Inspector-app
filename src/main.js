// Point d'entrée de l'application.
import './styles.css';
import { storageService as st } from './storage/storageService.js';
import { route, demarrer } from './router.js';
import { demanderPersistance } from './persistance.js';
import { demarrerPWA } from './pwa.js';
import { h, bouton } from './ui/dom.js';
import { definirBandeau } from './ui/bandeauxGlobaux.js';
import { ecranAccueil } from './screens/accueil.js';
import { ecranParametresProjet } from './screens/parametresProjet.js';
import { ecranProjet } from './screens/projet.js';
import { ecranConstat } from './screens/constat.js';
import { ecranParametresGeneraux } from './screens/parametresGeneraux.js';
import { ecranPlans } from './screens/plans.js';

route('/', ecranAccueil);
route('/projet/:id', ecranProjet);
route('/projet/:id/parametres', ecranParametresProjet);
route('/projet/:id/constat/:cid', ecranConstat);
route('/parametres', ecranParametresGeneraux);
route('/projet/:id/plans', ecranPlans);

async function lancer() {
  const app = document.getElementById('app');
  try {
    await st.init();
  } catch (e) {
    app.replaceChildren(
      h(
        'div',
        { class: 'contenu' },
        h('h1', {}, 'Impossible d’ouvrir les données'),
        h('p', {}, e.message),
        h('p', {}, 'Fermez les autres onglets de l’application, puis rechargez la page.'),
        bouton('Recharger', () => location.reload(), { variante: 'primaire' }),
      ),
    );
    return;
  }

  st.onEvent((ev) => {
    if (ev.type === 'versionchange' || ev.type === 'ferme') {
      definirBandeau(
        'db',
        'danger',
        'Une version plus récente de l’application est ouverte ailleurs. ',
        bouton('Recharger', () => location.reload(), { variante: 'primaire' }),
      );
    }
  });

  await demanderPersistance();
  demarrer(app);
  demarrerPWA();
}

lancer();

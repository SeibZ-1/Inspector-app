// Numéro de version affiché, lu dans package.json (le modifier là-bas à chaque publication).
// Importé comme module (et non via `define`) pour que tout changement de version
// change le nom du fichier construit, et donc soit détecté comme mise à jour.
import { version } from '../package.json';

export const VERSION_APP = version;

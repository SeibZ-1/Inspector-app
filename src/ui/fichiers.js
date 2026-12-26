// Enregistrement et partage de fichiers produits par l'application.

/** Propose le fichier au téléchargement (dossier « Téléchargements » sur Android et PC). */
export function telecharger(blob, nom) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nom;
  a.rel = 'noopener';
  document.body.append(a);
  a.click();
  a.remove();
  // Laisser le temps au navigateur de lire le fichier avant de libérer la mémoire
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Vrai si l'appareil sait partager ce type de fichier (Android : Drive, e-mail…). */
export function partageDisponible(blob, nom) {
  try {
    return !!navigator.canShare?.({ files: [new File([blob], nom, { type: blob.type })] });
  } catch {
    return false;
  }
}

/** Ouvre le menu de partage du système. Renvoie false si l'utilisateur annule. */
export async function partager(blob, nom) {
  try {
    await navigator.share({ files: [new File([blob], nom, { type: blob.type })], title: nom });
    return true;
  } catch (e) {
    if (e?.name === 'AbortError') return false;
    throw new Error('Le partage a échoué : ' + (e?.message || e));
  }
}

/** Ouvre le sélecteur de fichiers et renvoie les fichiers choisis (ou [] si annulé). */
export function choisirFichiers({ accept = '', multiple = false } = {}) {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.multiple = multiple;
    input.addEventListener('change', () => resolve([...input.files]));
    input.addEventListener('cancel', () => resolve([]));
    input.click();
  });
}

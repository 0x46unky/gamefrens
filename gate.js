// Einfache Zugangssperre für neue Spieler (bewusst nur eine schwache Hürde, kein echter Schutz).
// Wird synchron im <head> jeder Seite geladen und leitet ohne Freischaltung auf gate.html um.
(() => {
  const KEY = 'frens.gate';
  const TOKEN = '2a06c530a38c6efca65cb48e88ca5632af63152a9ad06ddd3b7d85d387fbaf92'; // SHA-256 des Passworts
  // Wer schon in einem Spiel angemeldet war (oder Gast gewählt hat), ist kein neuer Spieler
  const PLAYER_KEYS = ['ratne.player', 'fren.player', 'fren3d.player', 'snek.player', 'curve.player', 'space.player', 'tank.player'];
  try {
    if (localStorage.getItem(KEY) === TOKEN) return;
    if (PLAYER_KEYS.some(k => localStorage.getItem(k))) { localStorage.setItem(KEY, TOKEN); return; }
  } catch (_) {
    return; // kein Speicher verfügbar: nicht aussperren, die Freischaltung ließe sich ohnehin nicht merken
  }
  document.documentElement.style.visibility = 'hidden';
  const root = document.currentScript.src.replace(/gate\.js(\?.*)?$/, '');
  location.replace(root + 'gate.html?next=' + encodeURIComponent(location.pathname + location.search + location.hash));
})();
